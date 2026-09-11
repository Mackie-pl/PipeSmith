import { expect, test } from 'bun:test';
import { DEFAULT_EVALUATION } from '../../types/evaluation';

// Explicit opt-in: creates and removes only its own fixture scenario in the configured DB.
test.skipIf(process.env.PIPESMITH_EVALUATION_DB_TEST !== '1')('evaluation API persists immutable revisions, snapshots, reviews and published provenance', async () => {
  const { prisma } = await import('../../db/db');
  const { Elysia } = await import('elysia');
  const { evaluations } = await import('./index');
  const app = new Elysia().use(evaluations);
  const fixture = await prisma.scenario.create({ data: { name: `Evaluation integration fixture ${crypto.randomUUID()}` } });
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await app.handle(new Request(`http://localhost/evaluations${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }));
    return { status: response.status, body: await response.json() as any };
  };
  const wait = async (id: number) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const result = await request(`/${id}?includeSamples=true`);
      if (result.body.status !== 'RUNNING') return result.body;
      await Bun.sleep(20);
    }
    throw new Error('Evaluation did not finish');
  };
  try {
    const initial = await request(`/scenarios/${fixture.id}`);
    expect(initial.status).toBe(200); expect(initial.body.revisionId).toBe(0);
    const def = structuredClone(DEFAULT_EVALUATION);
    def.criteria.push({ ...def.criteria[0], id: 'clarity', name: 'Clarity', description: 'Does the explanation read clearly?', grader: 'human', requiresReference: false, levels: [{ score: 0, description: 'Unclear' }, { score: 2, description: 'Clear' }] });
    const saved = await request(`/scenarios/${fixture.id}`, 'PUT', { baseRevisionId: 0, definition: def });
    expect(saved.status).toBe(200);
    expect((await request(`/scenarios/${fixture.id}`, 'PUT', { baseRevisionId: 0, definition: def })).status).toBe(409);
    const bad = { ...def, criteria: [{ ...def.criteria[0], weight: 0 }] };
    expect((await request(`/scenarios/${fixture.id}`, 'PUT', { baseRevisionId: saved.body.revisionId, definition: bad })).status).not.toBe(200);
    const preview = await request('/preview', 'POST', { definition: DEFAULT_EVALUATION, input: {}, output: false, expectedOutput: false, hasReference: true });
    expect(preview.status).toBe(200); expect(preview.body.score).toBe(1);
    expect((await request('/preview', 'POST', { definition: DEFAULT_EVALUATION, output: false, hasReference: true })).status).toBe(400);
    expect((await request('/preview', 'POST', { definition: DEFAULT_EVALUATION, output: null, expectedOutput: null, hasReference: true })).body.score).toBe(1);
    const example = await prisma.example.create({ data: { scenarioId: fixture.id, inputData: { text: 'original input' }, expectedOutput: false } });
    const pipeline = await prisma.pipeline.create({ data: { name: 'Fixture', scenarioId: fixture.id, versions: { create: { version: 'fixture', steps: {}, errors: [] } } }, include: { versions: true } });
    const step = await prisma.step.create({ data: { pipelineId: pipeline.id, handlerType: 'EXIT', handlerConfig: {}, outputSchema: {} } });
    const experiment = await prisma.experiment.create({ data: { name: 'Fixture', scenarioId: fixture.id, pipelineId: pipeline.id, pipelineVersionId: pipeline.versions[0].id } });
    const run = await prisma.run.create({ data: { experimentId: experiment.id, status: 'COMPLETED', totalExamples: 1,
      evaluationDataset: [{ id: example.id, inputData: { text: 'original input' }, expectedOutput: false }],
      runStep: { create: { stepId: step.id, exampleId: example.id, status: 'COMPLETED', output: false } },
    } });
    // Changing the live dataset must not change the captured reference used for scoring.
    await prisma.example.update({ where: { id: example.id }, data: { expectedOutput: true, inputData: { text: 'edited input' } } });
    const started = await request(`/runs/${run.id}`, 'POST', {});
    expect(started.status).toBe(200);
    const first = await wait(started.body.evaluationId);
    expect(first.status).toBe('AWAITING_REVIEW');
    expect(first.referenceSource).toBe('run_snapshot');
    expect(first.samples[0].expectedOutput).toBe(false);
    expect(first.samples[0].input).toEqual({ text: 'original input' });
    expect(first.results[0].criteria[0].score).toBe(1);
    expect((await request(`/${first.id}`)).body).not.toHaveProperty('samples');
    expect((await request(`/${first.id}/publish`, 'POST', {})).status).toBe(400);
    const reviewed = await request(`/${first.id}/review`, 'POST', { reviewer: 'Fixture reviewer', grades: [{ exampleId: example.id, criterionId: 'clarity', score: 2, explanation: 'Clear and concise' }] });
    expect(reviewed.status).toBe(200);
    const second = await wait(reviewed.body.evaluationId);
    expect(second.id).not.toBe(first.id); expect(second.sourceId).toBe(first.id); expect(second.summary.score).toBe(1);
    expect((await request(`/${first.id}`)).body.summary.score).toBeNull();
    expect((await request(`/${second.id}/publish`, 'POST', {})).status).toBe(200);
    const published = await prisma.run.findUniqueOrThrow({ where: { id: run.id } });
    expect(published.metrics).toMatchObject({ metrics: { quality: 1, coverage: 1 }, labels: { evaluationId: String(second.id), evaluationRevision: String(saved.body.revisionId) } });
    expect((await request(`/runs/${run.id}`)).body.evaluations).toHaveLength(2);
    const another = await request(`/scenarios/${fixture.id}`, 'PUT', { baseRevisionId: saved.body.revisionId, definition: DEFAULT_EVALUATION });
    expect(another.status).toBe(200);
    expect((await request(`/${second.id}`)).body.definition.criteria).toHaveLength(2);
    const rescore = await request(`/runs/${run.id}`, 'POST', { revisionId: 0 });
    expect((await wait(rescore.body.evaluationId)).summary.score).toBe(1);
    expect((await request('/scenarios/2147483647')).status).toBe(404);
  } finally {
    // RunStep -> Step has no cascade; remove our fixture's experiments first.
    await prisma.experiment.deleteMany({ where: { scenarioId: fixture.id } });
    await prisma.scenario.delete({ where: { id: fixture.id } });
    await prisma.$disconnect();
  }
}, 30_000);
