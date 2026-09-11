import { afterAll, beforeAll, expect, test } from "bun:test";
import { DEFAULT_EVALUATION, EvaluationDefinitionSchema } from '../../be/src/types/evaluation';
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve } from "node:path";
import { createApiClient } from "../src/client";
import { parseOutputSchema } from "../src/schema";
import { createSimplePipeline, type SimplePipelineInput } from "../src/workflow";
import { Value } from "@sinclair/typebox/value";
import { PipelinesModel } from "../../be/src/modules/pipelines/model";
import { addItemBody } from "../../be/src/modules/examples/model";
import { exampleInputCharsCount } from '../../be/src/db/helpers/example-chars-count';
import { PipelineInputCreate } from "../../be/generated/prismabox/Pipeline";
import { ExperimentInputCreate } from "../../be/generated/prismabox/Experiment";
import { ScenarioInputUpdate } from "../../be/generated/prismabox/Scenario";
import { OutputSchema } from "../../be/src/types/output-schema";
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const outputSchema = { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false };
const calls: { method: string; path: string; body: any }[] = [];
let scenario: any;
let example: any;
let graph: any;
let experiment: any;
let cancelled = false;
let imported: any[] = [];
let versionId = 6;
let experimentId = 7;

// Real HTTP + real MCP stdio subprocess. The fixture models the backend's
// intentionally different response envelopes; no DB or paid provider is used.
const backend = Bun.serve({
  hostname: "127.0.0.1", port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const body = method === "GET" ? undefined : await request.text().then(text => text ? JSON.parse(text) : undefined);
    calls.push({ method, path: path + url.search, body });
    const json = (data: unknown, status = 200) => Response.json(data, { status });
    if (path === '/evaluations/scenarios/1' && method === 'GET') return json({ revisionId: 0, definition: DEFAULT_EVALUATION });
    if (path === '/evaluations/scenarios/1' && method === 'PUT') return json({ revisionId: 3, definition: body.definition });
    if (path === '/evaluations/preview') return json({ exampleId: 0, score: 1, passed: true, criteria: [] });
    if (path === '/evaluations/runs/9' && method === 'POST') return json({ evaluationId: 17, runId: 9, status: 'RUNNING' });
    if (path === '/evaluations/runs/9') return json({ evaluations: [{ id: 17, status: 'AWAITING_REVIEW' }] });
    if (path === '/evaluations/17') return json({ id: 17, status: 'AWAITING_REVIEW', results: [{ exampleId: 2, criteria: [] }], ...(url.searchParams.get('includeSamples') === 'true' ? { samples: [{ input: 'fixture input' }] } : {}) });
    if (path === '/evaluations/17/review') return json({ evaluationId: 18, runId: 9, sourceId: 17 });
    if (path === '/evaluations/18/publish') return json({ evaluationId: 18, runId: 9 });
    if (path === "/models") return json([{ id: 5, name: "fixture-model", variants: [{ id: 6, provider: { apiKey: "private-fixture-key", encryptedKey: "private-encrypted-key" } }] }, { id: 15, name: 'second-model', variants: [{ id: 16 }] }]);
    if (path === '/providers') return json([{ id: 1, name: 'Fixture', allowModelSearch: true, apiKey: 'private-key' }]);
    if (path === '/providers/item/1') return json({ allowModelSearch: true });
    if (path === '/providers/item/1/models') return json([{ id: 'vendor/sonnet', pricing: { prompt: '0.000003' } }]);
    if (path === '/providers/item/1/pin-model') return json({ modelId: 5, modelVariantId: 6 });
    if (path === "/scenarios" && method === "POST") return json(scenario = { id: 1, ...body });
    if (path === "/scenarios" && method === "GET") return json([scenario].filter(Boolean));
    if (path === "/scenarios/item/1" && method === "PUT") return json(scenario = { ...scenario, ...body });
    if (path === "/scenarios/item/1") return json({ item: scenario });
    if (path === "/examples/item") return json({ item: example = { id: 2, ...body } });
    if (path === '/examples/item/2' && method === 'PUT') return json({ item: example = { ...example, ...body } });
    if (path === '/examples/items' && method === 'POST') { imported = body; return json({ items: body.length, exampleIds: body.map((_: any, i: number) => 100 + i) }); }
    if (path === "/examples/items") return json({ items: example ? [example] : [] });
    if (path === "/pipelines" && method === "POST") { graph = undefined; versionId = 6; return json({ pipeline: { id: 3 }, version: { id: 4 } }); }
    if (path === "/pipelines/3/steps" && method === "GET") return json({ data: graph ? graph.steps.map((s: any) => ({ ...s, id: s.id ?? 12 })) : [{ id: 10, handlerType: "ENTRY" }, { id: 11, handlerType: "EXIT" }] });
    if (path === "/pipelines/3/steps" && method === "PUT") { graph = body; return json({ version: { id: ++versionId, version: "v1.1.0" } }); }
    if (path === "/pipelines/3") return json({ item: { id: 3, scenarioId: 1, versions: Array.from({ length: versionId - 6 }, (_, i) => ({ id: 7 + i, errors: [] })) } });
    if (path === "/experiments" && method === "POST") return json({ experiment: experiment = { id: ++experimentId, ...body } });
    if (path === "/experiments/8") return json({ data: { ...experiment, scenarioId: 1 } });
    if (path === "/experiments/8/run") return json({ runId: 9, message: "Experiment execution started", plan: { examples: [{ inputData: 'large-private-input'.repeat(20000) }] } });
    if (path === "/experiments/8/runs") return json({ runs: [{ id: 9, status: "COMPLETED" }] });
    if (path === "/experiments/runs/9/status") return json({ runId: 9, stats: { status: cancelled ? "CANCELED" : "COMPLETED" } });
    if (path === "/experiments/runs/9/details") return json({ output: { name: "Ada" } });
    if (path === '/experiments/runs/9/results') return json({ runId: 9, examples: [{ exampleId: 2, output: { name: 'Ada' }, totalCostNano: '362901000', durationMs: 100 }], nextPage: null });
    if (path === '/experiments/scored') return json({ runs: [{ id: 9, modelName: 'fixture-model', totalCostNano: '362901000', durationMs: 100, metrics: null, executionSucceededExamples: 6, executionFailedExamples: 0, groundTruthMismatchExamples: 6 }] });
    if (path === '/experiments/runs/9/metrics') return json({ runId: 9, ...body });
    if (path === "/experiments/runs/9/cancel") { cancelled = true; return json({ runId: 9 }); }
    if (path === "/failure") return json({ error: "Invalid model", provider: { apiKey: "private-error-key" } }, 422);
    if (path === "/html") return new Response("private-text-response", { status: 500 });
    if (path === "/slow") { await Bun.sleep(100); return json({}); }
    return json({ error: "Missing fixture route", path }, 404);
  },
});
const client = new Client({ name: "pipesmith-test", version: "1.0.0" });
let stderr = "";
beforeAll(async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["run", resolve(import.meta.dir, "../src/index.ts")],
    env: { ...process.env as Record<string, string>, PIPESMITH_URL: `http://127.0.0.1:${backend.port}` },
    stderr: "pipe",
  });
  transport.stderr?.on("data", chunk => { stderr += chunk.toString(); });
  await client.connect(transport);
});
afterAll(async () => { await client.close(); backend.stop(true); });

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, JSON.stringify(result)).not.toBe(true);
  return result.structuredContent as any;
}

test('MCP evaluation tools share the definition contract and preserve explicit grading/publishing actions', async () => {
  const { tools } = await client.listTools();
  expect(tools.map(t => t.name)).toEqual(expect.arrayContaining(['get_scenario_evaluation', 'set_scenario_evaluation', 'preview_evaluation', 'evaluate_run', 'get_evaluation_results', 'list_run_evaluations', 'submit_evaluation_review', 'publish_evaluation']));
  expect(tools.find(t => t.name === 'preview_evaluation')?.annotations?.readOnlyHint).toBe(false);
  expect(tools.find(t => t.name === 'publish_evaluation')?.annotations?.destructiveHint).toBe(true);
  expect((await call('get_scenario_evaluation', { scenarioId: 1 })).revisionId).toBe(0);
  const definition = structuredClone(DEFAULT_EVALUATION);
  definition.criteria.push({ ...definition.criteria[0], id: 'quality', grader: 'human', description: 'Is the answer useful?', requiresReference: false, levels: [{ score: 0, description: 'No' }, { score: 2, description: 'Yes' }] });
  expect((await call('set_scenario_evaluation', { scenarioId: 1, baseRevisionId: 0, definition })).revisionId).toBe(3);
  expect(Value.Check(EvaluationDefinitionSchema, calls.at(-1)!.body.definition)).toBe(true);
  const before = calls.length;
  const invalid = { ...definition, criteria: [definition.criteria[0], definition.criteria[0]] };
  expect((await client.callTool({ name: 'set_scenario_evaluation', arguments: { scenarioId: 1, baseRevisionId: 3, definition: invalid } })).isError).toBe(true);
  expect(calls.length).toBe(before);
  await call('preview_evaluation', { definition: DEFAULT_EVALUATION, output: false, expectedOutput: false, hasReference: true });
  expect(calls.at(-1)!.body.output).toBe(false);
  expect((await call('evaluate_run', { runId: 9, revisionId: 3 })).evaluationId).toBe(17);
  expect((await call('list_run_evaluations', { runId: 9 })).evaluations).toHaveLength(1);
  expect(await call('get_evaluation_results', { evaluationId: 17 })).not.toHaveProperty('samples');
  expect((await call('get_evaluation_results', { evaluationId: 17, includeSamples: true })).samples).toHaveLength(1);
  expect((await call('submit_evaluation_review', { evaluationId: 17, reviewer: 'Test reviewer', grades: [{ exampleId: 2, criterionId: 'quality', score: 2, explanation: 'Meets the criterion' }] })).evaluationId).toBe(18);
  expect((await call('publish_evaluation', { evaluationId: 18 })).runId).toBe(9);
});

test("MCP discovery exposes tools, annotations and schema guide without credentials", async () => {
  const { tools } = await client.listTools();
  expect(tools.map(t => t.name)).toEqual(expect.arrayContaining(['add_examples_from_file', 'update_example', 'pin_model', 'search_provider_models', 'create_model_sweep', 'compare_runs', 'set_run_metrics']));
  expect(tools.find(t => t.name === "run_experiment")?.annotations?.readOnlyHint).toBe(false);
  expect(tools.find(t => t.name === "list_models")?.annotations?.readOnlyHint).toBe(true);
  expect((await client.readResource({ uri: "pipesmith://guide" })).contents[0]).toHaveProperty("text");
  const models = await call("list_models");
  expect(JSON.stringify(models)).not.toContain("private-");
  expect(models.data[0].variants[0].provider.apiKey).toBe("[redacted]");
});

test("agent can create scenario, schema, example, pipeline, experiment and run over stdio", async () => {
  expect((await call("create_scenario", { name: "Extract person" })).id).toBe(1);
  await call("set_scenario_schema", { scenarioId: 1, schema: outputSchema });
  await call("add_example", { scenarioId: 1, inputData: { text: "My name is Ada" }, expectedOutput: { name: "Ada" }, fileURLs: ["https://example.com/input.png"] });
  expect(example.scenario).toEqual({ connect: { id: 1 } });
  expect(example.expectedOutputType).toBe("JSON");
  const pipeline = await call("create_simple_pipeline", { name: "Person extractor", scenarioId: 1, modelId: 5, modelVariantId: 6 });
  expect(pipeline).toEqual({ pipelineId: 3, pipelineVersionId: 7, version: "v1.1.0" });
  expect(graph.steps.map((step: any) => step.handlerType)).toEqual(["ENTRY", "LLM", "EXIT"]);
  expect(graph.steps.map((step: any) => step.dependsOnInput)).toEqual([[], [10], ["extract"]]);
  expect(graph.steps[0].outputSchema).toEqual({ type: "object" });
  expect(graph.steps[2].outputSchema).toEqual({ type: "object" });
  expect(graph.steps[1].modelVariant).toEqual({ connect: { id: 6 } });
  expect(graph.steps[1].handlerConfig.temperature).toBe(0);
  expect(graph.steps[1].outputSchema).toEqual(outputSchema);
  await call("create_experiment", { name: "Baseline", scenarioId: 1, pipelineId: 3, pipelineVersionId: 7 });
  expect(experiment.pipelineVersion).toEqual({ connect: { id: 7 } });
  expect((await call("run_experiment", { experimentId: 8 })).runId).toBe(9);
  expect((await call("get_run_status", { runId: 9 })).stats.status).toBe("COMPLETED");
  expect((await call("get_run_results", { runId: 9, exampleIds: [2] })).examples[0].output).toEqual({ name: "Ada" });
  expect(calls.at(-1)?.path).toBe("/experiments/runs/9/results?page=1&pageSize=20&includeInput=false&includeLlmRequest=false&selectedExamples=2");
  await call("cancel_run", { runId: 9 });
  expect((await call("get_run_status", { runId: 9 })).stats.status).toBe("CANCELED");
  expect(stderr).toBe("");
});

test("invalid IDs and schemas fail without backend mutations", async () => {
  const count = calls.length;
  expect((await client.callTool({ name: "create_scenario", arguments: { name: "" } })).isError).toBe(true);
  expect((await client.callTool({ name: "get_scenario", arguments: { scenarioId: -1 } })).isError).toBe(true);
  expect((await client.callTool({ name: "set_scenario_schema", arguments: { scenarioId: 1, schema: { type: "array" } } })).isError).toBe(true);
  expect(calls.length).toBe(count);
});

test("emitted API payloads pass the backend's actual route and output-schema validators", () => {
  const payload = (method: string, path: string) => calls.find(c => c.method === method && c.path === path)!.body;
  for (const [schema, value] of [
    [ScenarioInputUpdate, payload("PUT", "/scenarios/item/1")],
    [addItemBody, payload("POST", "/examples/item")],
    [PipelineInputCreate, payload("POST", "/pipelines")],
    [PipelinesModel.updateStepsBody, graph],
    [ExperimentInputCreate, payload("POST", "/experiments")],
  ] as const) {
    expect([...Value.Errors(schema, value)]).toEqual([]);
  }
  for (const step of graph.steps) expect(Value.Check(OutputSchema, step.outputSchema)).toBe(true);
});

test("empty scenarios cannot start experiments", async () => {
  const savedExample = example;
  example = undefined;
  try {
    const before = calls.filter(c => c.path === "/experiments/8/run").length;
    const result = await client.callTool({ name: "run_experiment", arguments: { experimentId: 8 } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).toContain("no examples");
    expect(calls.filter(c => c.path === "/experiments/8/run").length).toBe(before);
  } finally { example = savedExample; }
});

test("partial pipeline creation reports its persisted ID without deleting data", async () => {
  const api = {
    get: async <T>(path: string): Promise<T> => {
      if (path.startsWith("/scenarios")) return { item: { expectedOutputSchema: outputSchema } } as T;
      if (path === "/models") return [{ id: 5, variants: [{ id: 6 }] }] as T;
      throw new Error("Fixture configuration failure");
    },
    post: async <T>(): Promise<T> => ({ pipeline: { id: 123 } }) as T,
    put: async <T>(): Promise<T> => { throw new Error("Unexpected write"); },
  };
  await expect(createSimplePipeline(api, { name: "Partial", scenarioId: 1, modelId: 5, modelVariantId: 6 } as SimplePipelineInput))
    .rejects.toThrow("Pipeline 123 was created but configuration failed");
});

test("wrong model pair and mismatched pipeline version are rejected before creation", async () => {
  const before = calls.filter(c => c.method === "POST").length;
  expect((await client.callTool({ name: "create_simple_pipeline", arguments: { name: "Bad", scenarioId: 1, modelId: 5, modelVariantId: 999 } })).isError).toBe(true);
  expect((await client.callTool({ name: "create_experiment", arguments: { name: "Bad", scenarioId: 1, pipelineId: 3, pipelineVersionId: 999 } })).isError).toBe(true);
  expect((await client.callTool({ name: "create_experiment", arguments: { name: "Bad", scenarioId: 99, pipelineId: 3, pipelineVersionId: 7 } })).isError).toBe(true);
  expect(calls.filter(c => c.method === "POST").length).toBe(before);
});

test("HTTP errors redact credentials and suppress arbitrary non-JSON bodies", async () => {
  const api = await createApiClient({ baseUrl: `http://127.0.0.1:${backend.port}` });
  let message = "";
  try { await api.get("/failure"); } catch (e) { message = (e as Error).message; }
  expect(message).toContain("HTTP 422");
  expect(message).not.toContain("private-error-key");
  await expect(api.get("/html")).rejects.toThrow("non-JSON");
  const short = await createApiClient({ baseUrl: `http://127.0.0.1:${backend.port}`, timeoutMs: 5 });
  await expect(short.get("/slow")).rejects.toThrow("timed out");
});

test("schema dialect preserves nested constraints and rejects unsupported keywords", () => {
  const schema = { type: "array", items: { type: "integer", min: 0, max: 100, nullable: true }, minItems: 1 };
  expect(parseOutputSchema(schema)).toEqual(schema);
  expect(() => parseOutputSchema({ type: "number", minimum: 0 })).toThrow();
  expect(() => parseOutputSchema({ type: "object", properties: { x: { $ref: "#/defs/X" } } })).toThrow();
});

test("client validates startup configuration", async () => {
  await expect(createApiClient({ baseUrl: "file:///tmp" })).rejects.toThrow("HTTP(S)");
  await expect(createApiClient({ timeoutMs: NaN })).rejects.toThrow("TIMEOUT");
  await expect(createApiClient({ caPath: resolve(import.meta.dir, "missing-ca.pem") })).rejects.toThrow("CA certificate not found");
});

test('large local JSONL imports preserve bytes and return only IDs; malformed rows never mutate', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'pipesmith-mcp-'));
  try {
    const text = 'Zażółć 🧪 "quoted" \\ escaped\n'.repeat(1100);
    const rows = Array.from({ length: 6 }, () => ({ source: { text }, answer: { name: 'Ada' } }));
    const filePath = resolve(directory, 'data.jsonl');
    await writeFile(filePath, rows.map(r => JSON.stringify(r)).join('\n'));
    const result = await call('add_examples_from_file', { scenarioId: 1, filePath, mapping: { inputData: 'source', expectedOutput: 'answer' } });
    expect(result.exampleIds).toHaveLength(6);
    expect(imported.map(r => r.inputData.text)).toEqual(rows.map(r => r.source.text));
    expect(JSON.stringify(result).length).toBeLessThan(200);
    await writeFile(filePath, JSON.stringify(rows[0]) + '\n{broken');
    const count = calls.length;
    expect((await client.callTool({ name: 'add_examples_from_file', arguments: { scenarioId: 1, filePath } })).isError).toBe(true);
    expect(calls.length).toBe(count);
    await writeFile(filePath, Buffer.from([0xff, 0xfe, 0x7b]));
    const encodingResult = await client.callTool({ name: 'add_examples_from_file', arguments: { scenarioId: 1, filePath } });
    expect(encodingResult.isError).toBe(true);
    expect(JSON.stringify(encodingResult)).toContain('UTF-8');
    expect(calls.length).toBe(count);
    const inputFilePath = resolve(directory, 'input.txt');
    await writeFile(inputFilePath, text);
    expect((await call('add_example', { scenarioId: 1, inputFilePath })).exampleId).toBe(2);
    expect(example.inputData).toBe(text);
    const oldInput = example.inputData;
    await call('update_example', { exampleId: 2, expectedOutput: null });
    expect(example.expectedOutput).toBeNull();
    expect(example.inputData).toBe(oldInput);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('structured JSON content survives MCP create, update and file import', async () => {
  const inputData = { city: 'Dopiewo', results: [{ title: 'Gminna Biblioteka Publiczna', score: 0.9, open: true, address: null }] };
  await call('add_example', { scenarioId: 1, inputData });
  expect(example.inputData).toEqual(inputData);
  expect(Value.Check(addItemBody, calls.at(-1)!.body)).toBe(true);
  expect(exampleInputCharsCount(example.inputData)).toBe(JSON.stringify(inputData).length);
  const updated = { ...inputData, results: [...inputData.results, { title: 'Centrum Kultury', score: 0, open: false, address: null }] };
  await call('update_example', { exampleId: 2, inputData: updated });
  expect(example.inputData).toEqual(updated);
  const directory = await mkdtemp(resolve(tmpdir(), 'pipesmith-json-input-'));
  try {
    const filePath = resolve(directory, 'examples.json');
    await writeFile(filePath, JSON.stringify([{ inputData }]));
    await call('add_examples_from_file', { scenarioId: 1, filePath, format: 'json' });
    expect(imported[0].inputData).toEqual(inputData);
    expect(exampleInputCharsCount(imported[0].inputData)).toBe(JSON.stringify(inputData).length);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('file import detects CSV and input/output JSON, supports nested paths, and rejects bad mappings before posting', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'pipesmith-import-formats-'));
  try {
    const input = { town: 'Dopiewo', results: [{ title: 'Biblioteka', score: 0, open: false }] };
    const output = { sources: [] };
    const filePath = resolve(directory, 'dataset.json');
    await writeFile(filePath, JSON.stringify([{ input, output }]));
    await call('add_examples_from_file', { scenarioId: 1, filePath });
    expect(imported[0].inputData).toEqual(input);
    expect(imported[0].expectedOutput).toEqual(output);
    expect(imported[0].expectedOutputType).toBe('JSON');
    expect(Value.Check(addItemBody, imported[0])).toBe(true);

    await writeFile(filePath, JSON.stringify({ data: { records: [{ payload: { source: input, label: false } }] } }));
    await call('add_examples_from_file', { scenarioId: 1, filePath, options: { recordsPath: '/data/records', inputPath: '/payload/source', outputPath: '/payload/label' } });
    expect(imported[0].expectedOutput).toBe(false);
    const before = calls.length;
    const invalid = await client.callTool({ name: 'add_examples_from_file', arguments: { scenarioId: 1, filePath, options: { inputPath: '/missing' } } });
    expect(invalid.isError).toBe(true);
    expect(calls.length).toBe(before);

    const csvPath = resolve(directory, 'dataset.csv');
    await writeFile(csvPath, 'answer;question\n0;"Zażółć; test"');
    await call('add_examples_from_file', { scenarioId: 1, filePath: csvPath, options: { inputColumn: 1, outputColumn: 0, separator: ';', outputType: 'JSON' } });
    expect(imported[0].inputData).toBe('Zażółć; test');
    expect(imported[0].expectedOutput).toBe(0);
    expect(Value.Check(addItemBody, imported[0])).toBe(true);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('start stays compact, catalog tools discover/pin, and unscored runs are comparable', async () => {
  const started = await call('run_experiment', { experimentId: 8 });
  expect(started.runId).toBe(9);
  expect(JSON.stringify(started).length).toBeLessThan(200);
  expect((await call('list_providers')).providers).toEqual([{ id: 1, name: 'Fixture', allowModelSearch: true }]);
  expect((await call('search_provider_models', { providerId: 1, query: 'sonnet' })).models[0].id).toBe('vendor/sonnet');
  expect((await call('pin_model', { providerId: 1, modelNameId: 'vendor/sonnet' })).modelVariantId).toBe(6);
  const comparison = await call('compare_runs', { scenarioId: 1 });
  expect(comparison.runs[0].metrics).toBeNull();
  expect(comparison.runs[0].executionFailedExamples).toBe(0);
  expect(comparison.comparisonPath).toBe('/comparisons/1');
  const score = await call('set_run_metrics', { runId: 9, metrics: { accuracy: 0.8 }, scorer: 'test-v1' });
  expect(score.metrics.accuracy).toBe(0.8);
});

test('sweep validates models before creating and creates experiments without starting paid runs', async () => {
  const before = calls.filter(c => c.method === 'POST').length;
  expect((await client.callTool({ name: 'create_model_sweep', arguments: { name: 'Sweep', scenarioId: 1, models: [{ modelId: 5, modelVariantId: 999 }] } })).isError).toBe(true);
  expect(calls.filter(c => c.method === 'POST').length).toBe(before);
  const starts = calls.filter(c => c.path === '/experiments/8/run').length;
  const pipelineCreates = calls.filter(c => c.method === 'POST' && c.path === '/pipelines').length;
  const result = await call('create_model_sweep', { name: 'Sweep', scenarioId: 1, models: [{ modelId: 5, modelVariantId: 6 }, { modelId: 15, modelVariantId: 16 }], systemPrompt: 'Shared prompt' });
  expect(result.complete).toBe(true);
  expect(result.experiments.map((e: any) => e.experimentId)).toEqual([9, 10]);
  expect(result.experiments.map((e: any) => e.pipelineVersionId)).toEqual([7, 8]);
  expect(calls.filter(c => c.method === 'POST' && c.path === '/pipelines').length - pipelineCreates).toBe(1);
  expect(graph.steps[1].id).toBe(12);
  expect(graph.steps[2].dependsOnInput).toEqual([12]);
  expect(graph.steps[1].handlerConfig.systemPrompt).toBe('Shared prompt');
  expect(calls.filter(c => c.path === '/experiments/8/run').length).toBe(starts);
});
