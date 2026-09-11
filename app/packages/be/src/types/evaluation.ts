import { Type as t, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

const text = (maxLength = 4000) => t.String({ minLength: 1, maxLength });
const unit = t.Number({ minimum: 0, maximum: 1 });
export const EvaluationCriterionSchema = t.Object({
  id: t.String({ pattern: '^[a-zA-Z][a-zA-Z0-9_-]{0,63}$' }),
  name: text(200),
  description: t.String({ maxLength: 8000 }),
  grader: t.Union([t.Literal('exact'), t.Literal('normalized'), t.Literal('numeric'), t.Literal('unordered'), t.Literal('llm'), t.Literal('human')]),
  path: t.String({ maxLength: 500, pattern: '^(|/([^~]|~[01])*)$' }),
  weight: t.Number({ exclusiveMinimum: 0, maximum: 1000 }),
  required: t.Boolean(),
  passThreshold: unit,
  requiresReference: t.Boolean(),
  tolerance: t.Optional(t.Number({ minimum: 0 })),
  levels: t.Array(t.Object({ score: t.Number({ minimum: 0, maximum: 100 }), description: text() }, { additionalProperties: false }), { maxItems: 20 }),
}, { additionalProperties: false });

export const EvaluationDefinitionSchema = t.Object({
  name: text(200),
  passThreshold: t.Union([unit, t.Null()]),
  criteria: t.Array(EvaluationCriterionSchema, { minItems: 1, maxItems: 30 }),
  judge: t.Optional(t.Object({
    modelVariantId: t.Integer({ minimum: 1 }),
    temperature: t.Number({ minimum: 0, maximum: 2 }),
    maxTokens: t.Integer({ minimum: 100, maximum: 16000 }),
  }, { additionalProperties: false })),
}, { additionalProperties: false });

export type EvaluationDefinition = Static<typeof EvaluationDefinitionSchema>;
export type EvaluationCriterion = Static<typeof EvaluationCriterionSchema>;
export const DEFAULT_EVALUATION: EvaluationDefinition = {
  name: 'Exact match', passThreshold: 1,
  criteria: [{ id: 'correctness', name: 'Correctness', description: 'The output matches the reference answer.', grader: 'exact', path: '', weight: 1, required: false, passThreshold: 1, requiresReference: true, levels: [] }],
};

export function parseEvaluation(value: unknown): EvaluationDefinition {
  if (!Value.Check(EvaluationDefinitionSchema, value)) {
    throw new Error([...Value.Errors(EvaluationDefinitionSchema, value)].slice(0, 5).map(e => `${e.path || '/'}: ${e.message}`).join('; '));
  }
  const ids = new Set<string>();
  if (!value.name.trim()) throw new Error('An evaluation name is required');
  for (const c of value.criteria) {
    if (ids.has(c.id)) throw new Error(`Duplicate criterion ID: ${c.id}`);
    ids.add(c.id);
    if (!c.name.trim()) throw new Error(`${c.id}: a name is required`);
    if (c.grader === 'human' || c.grader === 'llm') {
      const scores = c.levels.map(l => l.score);
      if (!c.description.trim() || scores.length < 2 || new Set(scores).size !== scores.length || Math.min(...scores) !== 0 || Math.max(...scores) <= 0 || c.levels.some(l => !l.description.trim())) {
        throw new Error(`${c.id}: a rubric needs a description and distinct, described score levels starting at 0`);
      }
    } else if (!c.requiresReference) throw new Error(`${c.id}: this rule requires a reference answer`);
    if (c.grader === 'numeric' && c.tolerance === undefined) throw new Error(`${c.id}: numeric tolerance is required`);
  }
  if (value.criteria.some(c => c.grader === 'llm') && !value.judge) throw new Error('Select a judge model for LLM criteria');
  return structuredClone(value);
}

export interface EvaluationSample {
  exampleId: number;
  input: unknown;
  output: unknown;
  expectedOutput: unknown;
  hasReference: boolean;
  outputAvailable: boolean;
  unavailableReason?: string;
}
export interface CriterionResult {
  criterionId: string;
  status: 'scored' | 'unscored' | 'error';
  score: number | null;
  normalizedScore: number | null;
  passed: boolean | null;
  explanation: string;
  grader: string;
  costNano?: string;
}
export interface ExampleEvaluation {
  exampleId: number;
  score: number | null;
  passed: boolean | null;
  criteria: CriterionResult[];
}
export interface EvaluationSummary {
  score: number | null;
  passRate: number | null;
  totalExamples: number;
  scoredExamples: number;
  unscoredExamples: number;
  errorExamples: number;
  coverage: number;
  criteria: Record<string, { score: number | null; scoredExamples: number }>;
}
export interface HumanGrade { exampleId: number; criterionId: string; score: number; explanation: string }
