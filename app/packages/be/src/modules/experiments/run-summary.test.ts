import { expect, test } from 'bun:test';
import { summarizeSteps } from './run-summary';
import { validateExpectedOutput } from '../examples/validate-expected';
import { catalogPriceToNanos } from '../inference/providers/catalog-pricing';

test('six completed model answers with mismatched ground truth are not execution failures', () => {
  const steps = Array.from({ length: 6 }, (_, exampleId) => [
    { exampleId, status: 'COMPLETED', outputValid: true, duration: 10, step: { handlerType: 'LLM' }, llmData: { costNano: 60_483_500n, totalTokens: 100 } },
    { exampleId, status: 'COMPLETED', outputValid: false, duration: 1, step: { handlerType: 'EXIT' }, llmData: null },
  ]).flat();
  expect(summarizeSteps(steps)).toEqual({ executionFailedExamples: 0, executionSucceededExamples: 6, groundTruthMismatchExamples: 6, outputValidationFailedExamples: 0, totalCostNano: 362_901_000n, totalTokens: 600 });
  steps[0].status = 'FAILED';
  expect(summarizeSteps(steps).executionFailedExamples).toBe(1);
  expect(summarizeSteps(steps).executionSucceededExamples).toBe(5);
});

test('ground truth validates nested constraints before a paid run and permits clearing', () => {
  const schema = { type: 'object', properties: { rows: { type: 'array', items: { type: 'integer', min: 0 } } }, required: ['rows'], additionalProperties: false };
  expect(() => validateExpectedOutput(schema, { result: { rows: [1] } })).toThrow('expectedOutput');
  expect(() => validateExpectedOutput(schema, { rows: [-1] })).toThrow();
  expect(() => validateExpectedOutput(schema, { rows: [1] })).not.toThrow();
  expect(() => validateExpectedOutput(schema, null)).not.toThrow();
  expect(() => validateExpectedOutput({ type: 'boolean' }, false)).not.toThrow();
  expect(() => validateExpectedOutput({ type: 'integer', min: 1 }, 0)).toThrow();
  expect(() => validateExpectedOutput({ type: 'string', minLength: 1 }, '')).toThrow();
});

test('catalog prices convert USD/token to nanos without silently making unknown rates free', () => {
  expect(catalogPriceToNanos('0.000003', true)).toBe(3000);
  expect(catalogPriceToNanos('0', true)).toBe(0);
  for (const price of [undefined, '-1', 'bad', '', '1oops']) expect(() => catalogPriceToNanos(price, true)).toThrow();
});
