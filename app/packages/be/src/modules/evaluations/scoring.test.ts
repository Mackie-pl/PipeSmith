import { describe, expect, test } from 'bun:test';
import { DEFAULT_EVALUATION, parseEvaluation, type EvaluationCriterion, type EvaluationDefinition, type EvaluationSample } from '../../types/evaluation';
import { applyHumanReview, deepEqual, evaluateSample, scored, selectValue, summarizeEvaluation } from './scoring';

const definition = () => structuredClone(DEFAULT_EVALUATION);
const sample = (output: unknown, expectedOutput: unknown): EvaluationSample => ({ exampleId: 1, input: { text: 'input' }, output, expectedOutput, hasReference: true, outputAvailable: true });
const rubric = (): EvaluationCriterion => ({ ...definition().criteria[0], id: 'quality', name: 'Quality', description: 'Does the answer satisfy the request?', grader: 'human', requiresReference: false, levels: [{ score: 0, description: 'No' }, { score: 2, description: 'Partly' }, { score: 4, description: 'Fully' }] });

test('exact matching retains false, zero, null and empty strings and rejects extra fields', async () => {
  for (const value of [false, 0, null, '', { a: 1, b: [false] }]) expect((await evaluateSample(definition(), sample(value, value))).score).toBe(1);
  expect(deepEqual({ b: 2, a: 1 }, { a: 1, b: 2 })).toBe(true);
  expect(deepEqual({ a: 1, b: 2 }, { a: 1 })).toBe(false);
  expect(deepEqual([], {})).toBe(false);
  expect((await evaluateSample(definition(), sample(false, true))).score).toBe(0);
});

test('missing references and failed execution stay unscored; no perfect empty result', async () => {
  const missing = await evaluateSample(definition(), { ...sample(false, null), hasReference: false });
  const failed = await evaluateSample(definition(), { ...sample(false, false), outputAvailable: false });
  expect(missing.score).toBeNull(); expect(failed.score).toBeNull(); expect(failed.passed).toBeNull();
  const summary = summarizeEvaluation(definition(), [missing, failed]);
  expect(summary).toMatchObject({ score: null, passRate: null, coverage: 0, unscoredExamples: 2 });
  expect(summarizeEvaluation(definition(), []).score).toBeNull();
});

test('JSON Pointer escapes and missing versus null references are respected', async () => {
  expect(selectValue({ 'a/b': { '~': false } }, '/a~1b/~0')).toBe(false);
  expect(selectValue({}, '/constructor')).toBeUndefined();
  const d = definition(); d.criteria[0].path = '/value';
  expect((await evaluateSample(d, sample({}, {}))).score).toBeNull();
  expect((await evaluateSample(d, sample({}, { value: null }))).score).toBe(0);
  expect((await evaluateSample(d, sample({ value: null }, { value: null }))).score).toBe(1);
});

test('normalized text and numeric tolerance are explicit rules', async () => {
  const d = definition(); d.criteria[0].grader = 'normalized';
  expect((await evaluateSample(d, sample('  No\n SPAM ', 'no spam'))).score).toBe(1);
  expect((await evaluateSample(d, sample(12, 12))).criteria[0].status).toBe('error');
  d.criteria[0].grader = 'numeric'; d.criteria[0].tolerance = 0.5;
  expect((await evaluateSample(d, sample(10.5, 10))).score).toBe(1);
  expect((await evaluateSample(d, sample(10.6, 10))).score).toBe(0);
  expect((await evaluateSample(d, sample('10', 10))).score).toBe(0);
});

test('unordered arrays preserve duplicate counts and structural item equality', async () => {
  const d = definition(); d.criteria[0].grader = 'unordered';
  expect((await evaluateSample(d, sample([{ id: 2 }, { id: 1 }], [{ id: 1 }, { id: 2 }]))).score).toBe(1);
  expect((await evaluateSample(d, sample([1, 1], [1, 2]))).score).toBe(0);
  expect((await evaluateSample(d, sample([], []))).score).toBe(1);
});

test('weights normalize rubric levels; required criteria can fail an otherwise passing answer', async () => {
  const d: EvaluationDefinition = { name: 'Mixed', passThreshold: 0.5, criteria: [
    { ...definition().criteria[0], path: '/verdict', required: true, weight: 1 },
    { ...rubric(), grader: 'llm', weight: 3 },
  ] };
  const result = await evaluateSample(d, sample({ verdict: false }, { verdict: true }), async c => scored(c, 4, 'Meets the rubric'));
  expect(result.score).toBe(0.75); expect(result.passed).toBe(false);
  d.criteria[0].required = false;
  const pass = await evaluateSample(d, sample({ verdict: false }, { verdict: true }), async c => scored(c, 4, 'Meets the rubric'));
  expect(pass.passed).toBe(true);
});

test('judge failures preserve rule scores but never become zero-quality measurements', async () => {
  const d = definition(); d.criteria.push({ ...rubric(), grader: 'llm' });
  const result = await evaluateSample(d, sample(true, true), async () => { throw new Error('provider credential must not leak'); });
  expect(result.criteria[0].score).toBe(1); expect(result.criteria[1].status).toBe('error');
  expect(result.score).toBeNull(); expect(JSON.stringify(result)).not.toContain('credential');
  expect(summarizeEvaluation(d, [result]).criteria.correctness.score).toBe(1);
});

test('human review is immutable, explained, level-validated and restricted to human criteria', async () => {
  const d = definition(); d.criteria.push(rubric());
  const s = sample(true, true), original = [await evaluateSample(d, s)];
  const grade = { exampleId: 1, criterionId: 'quality', score: 2, explanation: 'Some requested details are missing' };
  const updated = applyHumanReview(d, [s], original, [grade], 'Alice');
  expect(original[0].score).toBeNull(); expect(updated[0].score).toBe(0.75);
  expect(updated[0].criteria[1].grader).toBe('human:Alice');
  expect(() => applyHumanReview(d, [s], original, [{ ...grade, score: 3 }], 'Alice')).toThrow('configured levels');
  expect(() => applyHumanReview(d, [s], original, [{ ...grade, criterionId: 'correctness' }], 'Alice')).toThrow();
  expect(() => applyHumanReview(d, [s], original, [grade, grade], 'Alice')).toThrow('Duplicate');
  expect(() => applyHumanReview(d, [{ ...s, outputAvailable: false }], original, [grade], 'Alice')).toThrow();
});

test('coverage and pass rate use measured examples, with unscored counts explicit', async () => {
  const d = definition();
  const rows = await Promise.all([evaluateSample(d, sample(true, true)), evaluateSample(d, sample(false, true)), evaluateSample(d, { ...sample(null, null), hasReference: false })]);
  expect(summarizeEvaluation(d, rows)).toMatchObject({ score: 0.5, passRate: 0.5, coverage: 2 / 3, scoredExamples: 2, totalExamples: 3 });
  d.passThreshold = null;
  expect((await evaluateSample(d, sample(true, true))).passed).toBeNull();
});

describe('definition validation', () => {
  test('rejects invalid weights, IDs, paths and ambiguous levels', () => {
    const d = definition();
    expect(parseEvaluation(d)).toEqual(d);
    expect(() => parseEvaluation({ ...d, criteria: [{ ...d.criteria[0], weight: 0 }] })).toThrow();
    expect(() => parseEvaluation({ ...d, criteria: [d.criteria[0], d.criteria[0]] })).toThrow('Duplicate');
    expect(() => parseEvaluation({ ...d, criteria: [{ ...d.criteria[0], path: '/bad~2escape' }] })).toThrow();
    expect(() => parseEvaluation({ ...d, criteria: [{ ...rubric(), levels: [{ score: 0, description: 'A' }, { score: 0, description: 'B' }] }] })).toThrow();
    expect(() => parseEvaluation({ ...d, criteria: [{ ...rubric(), grader: 'llm' }] })).toThrow('judge model');
    expect(() => parseEvaluation({ ...d, unexpected: true })).toThrow();
  });
});
