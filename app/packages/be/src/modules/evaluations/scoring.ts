import type { CriterionResult, EvaluationCriterion, EvaluationDefinition, EvaluationSample, EvaluationSummary, ExampleEvaluation, HumanGrade } from '../../types/evaluation';

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  return Object.keys(left).length === Object.keys(right).length && Object.keys(left).every(k => Object.prototype.hasOwnProperty.call(right, k) && deepEqual(left[k], right[k]));
}

/** JSON Pointer, with own-property lookup only. Empty pointer selects the root. */
export function selectValue(value: unknown, pointer: string): unknown {
  if (!pointer) return value;
  for (const token of pointer.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (value === null || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, key)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function unorderedEqual(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  const remaining = [...b];
  return a.every(item => {
    const i = remaining.findIndex(other => deepEqual(item, other));
    if (i < 0) return false;
    remaining.splice(i, 1);
    return true;
  });
}

export function unscored(c: EvaluationCriterion, explanation: string, status: 'unscored' | 'error' = 'unscored'): CriterionResult {
  return { criterionId: c.id, score: null, normalizedScore: null, passed: null, status, explanation, grader: c.grader };
}

export function scored(c: EvaluationCriterion, score: number, explanation: string, grader = c.grader as string): CriterionResult {
  const rubric = c.grader === 'llm' || c.grader === 'human';
  if (!Number.isFinite(score) || (rubric ? !c.levels.some(l => l.score === score) : score !== 0 && score !== 1)) throw new Error(`${c.id}: score must be one of the configured levels`);
  const normalizedScore = score / (rubric ? Math.max(...c.levels.map(l => l.score)) : 1);
  return { criterionId: c.id, status: 'scored', score, normalizedScore, passed: normalizedScore >= c.passThreshold, explanation, grader };
}

export type Judge = (criterion: EvaluationCriterion, sample: EvaluationSample) => Promise<CriterionResult>;
export async function evaluateSample(definition: EvaluationDefinition, sample: EvaluationSample, judge?: Judge): Promise<ExampleEvaluation> {
  const results: CriterionResult[] = [];
  for (const c of definition.criteria) {
    if (!sample.outputAvailable) { results.push(unscored(c, sample.unavailableReason ?? 'No completed final output')); continue; }
    if (c.requiresReference && !sample.hasReference) { results.push(unscored(c, 'No reference answer')); continue; }
    const actual = selectValue(sample.output, c.path);
    const expected = selectValue(sample.expectedOutput, c.path);
    if (c.requiresReference && expected === undefined) { results.push(unscored(c, 'Reference field is missing')); continue; }
    if (c.grader === 'human') { results.push(unscored(c, 'Awaiting human review')); continue; }
    if (c.grader === 'llm') {
      if (!judge) { results.push(unscored(c, 'Judge unavailable', 'error')); continue; }
      try { results.push(await judge(c, sample)); }
      catch { results.push(unscored(c, 'Judge request failed; retry in a new evaluation', 'error')); }
      continue;
    }
    let match = false;
    if (c.grader === 'exact') match = deepEqual(actual, expected);
    if (c.grader === 'normalized') {
      if (typeof expected !== 'string') { results.push(unscored(c, 'Reference must be text', 'error')); continue; }
      const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
      match = typeof actual === 'string' && normalize(actual) === normalize(expected);
    }
    if (c.grader === 'numeric') {
      if (typeof expected !== 'number') { results.push(unscored(c, 'Reference must be numeric', 'error')); continue; }
      match = typeof actual === 'number' && Number.isFinite(actual) && Math.abs(actual - expected) <= c.tolerance!;
    }
    if (c.grader === 'unordered') {
      if (!Array.isArray(expected)) { results.push(unscored(c, 'Reference must be an array', 'error')); continue; }
      match = Array.isArray(actual) && unorderedEqual(actual, expected);
    }
    results.push(scored(c, match ? 1 : 0, actual === undefined ? 'Output field is missing' : match ? 'Matches the reference under this rule' : 'Does not match the reference under this rule'));
  }
  return aggregateExample(definition, sample.exampleId, results);
}

export function aggregateExample(definition: EvaluationDefinition, exampleId: number, criteria: CriterionResult[]): ExampleEvaluation {
  const complete = criteria.length === definition.criteria.length && criteria.every(c => c.status === 'scored');
  const score = complete ? definition.criteria.reduce((sum, c) => sum + criteria.find(r => r.criterionId === c.id)!.normalizedScore! * c.weight, 0) / definition.criteria.reduce((sum, c) => sum + c.weight, 0) : null;
  const gatesPassed = definition.criteria.filter(c => c.required).every(c => criteria.find(r => r.criterionId === c.id)?.passed === true);
  const hasVerdict = definition.passThreshold !== null || definition.criteria.some(c => c.required);
  return { exampleId, criteria, score, passed: score === null || !hasVerdict ? null : gatesPassed && (definition.passThreshold === null || score >= definition.passThreshold) };
}

const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
export function summarizeEvaluation(definition: EvaluationDefinition, examples: ExampleEvaluation[], totalExamples = examples.length): EvaluationSummary {
  const scoredExamples = examples.filter(e => e.score !== null);
  return {
    score: mean(scoredExamples.map(e => e.score!)),
    passRate: mean(examples.filter(e => e.passed !== null).map(e => e.passed ? 1 : 0)),
    totalExamples, scoredExamples: scoredExamples.length,
    unscoredExamples: totalExamples - scoredExamples.length,
    errorExamples: examples.filter(e => e.criteria.some(c => c.status === 'error')).length,
    coverage: totalExamples ? scoredExamples.length / totalExamples : 0,
    criteria: Object.fromEntries(definition.criteria.map(c => {
      const values = examples.flatMap(e => e.criteria.filter(r => r.criterionId === c.id && r.status === 'scored').map(r => r.normalizedScore!));
      return [c.id, { score: mean(values), scoredExamples: values.length }];
    })),
  };
}

export function applyHumanReview(definition: EvaluationDefinition, samples: EvaluationSample[], examples: ExampleEvaluation[], grades: HumanGrade[], reviewer: string): ExampleEvaluation[] {
  if (!reviewer.trim()) throw new Error('A reviewer name is required');
  const result = structuredClone(examples), seen = new Set<string>();
  for (const grade of grades) {
    const key = `${grade.exampleId}:${grade.criterionId}`;
    if (seen.has(key)) throw new Error('Duplicate human grade');
    seen.add(key);
    const c = definition.criteria.find(c => c.id === grade.criterionId);
    const example = result.find(e => e.exampleId === grade.exampleId);
    const sample = samples.find(e => e.exampleId === grade.exampleId);
    if (!c || c.grader !== 'human' || !example || !sample?.outputAvailable || (c.requiresReference && (!sample.hasReference || selectValue(sample.expectedOutput, c.path) === undefined))) throw new Error('Human grade must target an available example and a human criterion with its required reference');
    if (!grade.explanation.trim()) throw new Error('A grading explanation is required');
    example.criteria = example.criteria.map(r => r.criterionId === c.id ? scored(c, grade.score, grade.explanation, `human:${reviewer.trim()}`) : r);
  }
  return result.map(e => aggregateExample(definition, e.exampleId, e.criteria));
}
