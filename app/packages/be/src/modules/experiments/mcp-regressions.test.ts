import { expect, test, mock } from 'bun:test';
import { Value } from '@sinclair/typebox/value';
import { StepCleared } from '../../types/step';
import type { OutputSchema } from '../../types/output-schema';

const schema: OutputSchema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false };
let writes = 0;
let update: any;
let stored: any;
let variantId: number | undefined;
let datasetExamples: { id: number; expectedOutput: unknown }[] = [{ id: 42, expectedOutput: { wrong: 'shape' } }];
const queries: any[] = [];
const rows = [
  { id: 1, exampleId: 1, status: 'COMPLETED', outputValid: true, duration: 1, output: { inputData: { text: 'large input'.repeat(20000) } }, step: { handlerType: 'ENTRY' }, llmData: null },
  { id: 2, exampleId: 1, status: 'COMPLETED', outputValid: true, duration: 100, output: { name: 'Ada' }, step: { handlerType: 'LLM' }, llmData: { costNano: 362901000n, totalTokens: 42, llmRequest: { messages: 'large prompt'.repeat(20000) } } },
  { id: 3, exampleId: 1, status: 'COMPLETED', outputValid: false, duration: 1, output: { name: 'Ada' }, step: { handlerType: 'EXIT' }, llmData: null },
];
mock.module('../../db/db', () => ({ prisma: {
  experiment: {
    findUniqueOrThrow: async () => ({ scenario: { expectedOutputSchema: schema, examples: datasetExamples } }),
    update: async () => { writes++; },
  },
  scenario: {
    findUniqueOrThrow: async () => ({ expectedOutputSchema: schema }),
    update: async () => ({}),
  },
  example: {
    create: (args: any) => { writes++; return Promise.resolve({ id: writes, ...args.data }); },
    findUniqueOrThrow: async () => ({ id: 1, scenarioId: 1 }),
    update: async (args: any) => { update = args.data; return { id: 1, scenarioId: 1 }; },
    aggregate: async () => ({ _avg: {}, _min: {}, _max: {}, _count: {} }),
    findMany: async () => [{ id: 1, inputData: { text: 'explicit input' } }],
  },
  run: { findUniqueOrThrow: async () => ({ id: 7, status: 'COMPLETED', totalExamples: 1 }) },
  runStep: {
    findUnique: async () => stored,
    findMany: async (args: any) => {
      queries.push(args);
      if (args.distinct) return [{ exampleId: 1 }];
      if (args.where.llmData) return rows.filter(r => r.llmData);
      if (args.where.step?.handlerType === 'ENTRY') return rows.filter(r => r.step.handlerType === 'ENTRY');
      if (args.where.step) return rows.filter(r => r.step.handlerType !== 'ENTRY');
      return rows;
    },
  },
  modelVariant: { findUniqueOrThrow: async ({ where }: any) => { variantId = where.id; return { id: where.id, model: { id: 11, name: 'saved-model' }, provider: { keys: [] } }; } },
  $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
} }));

const examples = await import('../examples/service');
const { getRunResults, startExecution } = await import('./service');
const { getRunStepFromDb } = await import('./execution/services/step-executor');

test('atomic import validates every expected output before any example write', async () => {
  const valid = { inputData: { text: 'input' }, scenario: { connect: { id: 1 } }, expectedOutput: { name: 'Ada' }, expectedOutputType: 'JSON' as const };
  await expect(examples.addItems([valid, { ...valid, expectedOutput: { wrapped: { name: 'Ada' } } }])).rejects.toThrow('Row 2');
  expect(writes).toBe(0);
  const result = await examples.addItems([valid, valid]);
  expect(result.exampleIds).toEqual([1, 2]);
});

test('clearing expected output keeps the existing input length unchanged', async () => {
  await examples.updateItem(1, { expectedOutput: null });
  expect(update.inputData).toBeUndefined();
  expect(update.inputDataCharsCount).toBeUndefined();
  expect(update.expectedOutput).toBeDefined();
});

test('invalid existing ground truth and empty datasets are rejected before a run can start', async () => {
  const before = writes;
  await expect(startExecution(1)).rejects.toThrow('Example 42: expectedOutput');
  expect(writes).toBe(before);
  datasetExamples = [];
  await expect(startExecution(1)).rejects.toThrow('no examples');
  expect(writes).toBe(before);
});

test('compact results retain output, exact cost and latency without fetching raw requests or ENTRY output', async () => {
  const result = await getRunResults(7);
  expect(result.examples[0].output).toEqual({ name: 'Ada' });
  expect(result.examples[0].totalCostNano).toBe(362901000n);
  expect(result.examples[0].durationMs).toBe(102);
  expect(result.examples[0].groundTruthMismatchExamples).toBe(1);
  expect(result.examples[0].executionFailedExamples).toBe(0);
  expect(result.examples[0]).not.toHaveProperty('inputData');
  expect(result.examples[0]).not.toHaveProperty('llmRequests');
  expect(queries.some(q => q.select?.llmData?.select?.llmRequest)).toBe(false);
  expect(queries.find(q => q.select?.output === true)?.where.step.handlerType.in).toEqual(['EXIT', 'LLM']);
  const debug = await getRunResults(7, { includeInput: true, includeLlmRequest: true });
  expect(debug.examples[0].inputData).toEqual({ text: 'large input'.repeat(20000) });
  expect(debug.examples[0].llmRequests?.length).toBe(1);
});

test('execution reads the saved model and prompts when a sweep retargets the live pipeline', async () => {
  const saved: any = { ...Value.Create(StepCleared), id: 10, handlerType: 'LLM', handlerConfig: { systemPrompt: 'saved prompt' }, outputSchema: schema, model: { id: 11, name: 'saved-model' }, modelVariant: { id: 12, model: { id: 11, name: 'saved-model' }, provider: { id: 13, name: 'Provider' } } };
  expect([...Value.Errors(StepCleared, saved)]).toEqual([]);
  stored = { stepId: 10, step: { ...saved, handlerConfig: { systemPrompt: 'new prompt' }, modelVariantId: 99 }, run: { experiment: { pipelineVersion: { steps: { steps: [saved] } } } } };
  const result = await getRunStepFromDb(1);
  expect(variantId).toBe(12);
  expect(result?.step.modelVariantId).toBe(12);
  expect(result?.step.handlerConfig).toEqual({ systemPrompt: 'saved prompt' });
  expect(result?.step.outputSchema).toEqual(schema);
});
