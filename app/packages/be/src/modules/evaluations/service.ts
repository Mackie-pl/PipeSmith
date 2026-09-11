import { Prisma } from '@prisma/index';
import { prisma } from '../../db/db';
import { DEFAULT_EVALUATION, parseEvaluation, type EvaluationDefinition, type EvaluationSample, type EvaluationSummary, type ExampleEvaluation, type HumanGrade } from '../../types/evaluation';
import { applyHumanReview, evaluateSample, summarizeEvaluation, type Judge } from './scoring';
import { prepareJudge } from './judge';

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export class EvaluationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const checkedDefinition = (value: unknown) => {
  try { return parseEvaluation(value); } catch (e) { throw new EvaluationError((e as Error).message); }
};

export async function getDefinition(scenarioId: number, revisionId?: number) {
  if (!await prisma.scenario.findUnique({ where: { id: scenarioId }, select: { id: true } })) throw new EvaluationError('Scenario not found', 404);
  const revision = revisionId === 0 ? null : await prisma.evaluationRevision.findFirst({
    where: { scenarioId, ...(revisionId ? { id: revisionId } : {}) }, orderBy: { id: 'desc' },
  });
  if (revisionId && !revision) throw new EvaluationError('Evaluation revision does not belong to this scenario', 404);
  return { revisionId: revision?.id ?? 0, definition: checkedDefinition(revision?.definition ?? DEFAULT_EVALUATION), createdAt: revision?.createdAt ?? null };
}

export async function saveDefinition(scenarioId: number, value: unknown, baseRevisionId: number) {
  const definition = checkedDefinition(value);
  // Validate the model without invoking it or storing its credentials.
  if (definition.judge && definition.criteria.some(c => c.grader === 'llm')) {
    try { await prepareJudge(definition); } catch (e) { throw new EvaluationError((e as Error).message); }
  }
  return prisma.$transaction(async tx => {
    // Serialize edits to one scenario; stale UI/MCP edits return a conflict.
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "Scenario" WHERE id = ${scenarioId} FOR UPDATE`;
    if (!rows.length) throw new EvaluationError('Scenario not found', 404);
    const current = await tx.evaluationRevision.findFirst({ where: { scenarioId }, orderBy: { id: 'desc' } });
    if ((current?.id ?? 0) !== baseRevisionId) throw new EvaluationError('Evaluation changed. Reload the current revision before saving.', 409);
    const saved = await tx.evaluationRevision.create({ data: { scenarioId, definition: json(definition) } });
    return { revisionId: saved.id, definition, createdAt: saved.createdAt };
  });
}

export async function previewEvaluation(definitionValue: unknown, sample: EvaluationSample) {
  const definition = checkedDefinition(definitionValue);
  const { judge } = await prepareJudge(definition);
  return evaluateSample(definition, sample, judge);
}

/** Persisted outputs and references are captured before a grading job starts. */
export async function startEvaluation(runId: number, revisionId?: number) {
  const run = await prisma.run.findUnique({ where: { id: runId }, include: {
    experiment: { select: { scenarioId: true } },
    runStep: { select: { exampleId: true, status: true, output: true, step: { select: { handlerType: true } } } },
  } });
  if (!run) throw new EvaluationError('Run not found', 404);
  if (!['COMPLETED', 'FAILED', 'CANCELED'].includes(run.status)) throw new EvaluationError('Wait for the run to finish before evaluating', 409);
  const config = await getDefinition(run.experiment.scenarioId, revisionId);
  const { snapshot, judge } = await prepareJudge(config.definition);
  const referenceSource = Array.isArray(run.evaluationDataset) ? 'run_snapshot' : 'current_examples_legacy_run';
  const exampleIds = [...new Set(run.runStep.map(s => s.exampleId))];
  const dataset = Array.isArray(run.evaluationDataset) ? run.evaluationDataset as unknown as { id: number; inputData: unknown; expectedOutput?: unknown }[] :
    await prisma.example.findMany({ where: { id: { in: exampleIds } }, select: { id: true, inputData: true, expectedOutput: true } });
  const samples: EvaluationSample[] = dataset.map(example => {
    const exits = run.runStep.filter(s => s.exampleId === example.id && s.step.handlerType === 'EXIT');
    const outputAvailable = exits.length === 1 && exits[0].status === 'COMPLETED';
    return { exampleId: example.id, input: example.inputData, expectedOutput: example.expectedOutput ?? null,
      hasReference: example.expectedOutput !== null && example.expectedOutput !== undefined,
      output: outputAvailable ? exits[0].output : null, outputAvailable,
      ...(!outputAvailable ? { unavailableReason: exits.length > 1 ? 'Multiple final outputs; evaluation requires one EXIT per example' : 'No completed final output' } : {}),
    };
  });
  if (!samples.length) throw new EvaluationError('This run has no examples to evaluate');
  const record = await prisma.runEvaluation.create({ data: {
    runId, revisionId: config.revisionId || null, definition: json(config.definition),
    judgeSnapshot: snapshot ? json(snapshot) : Prisma.DbNull, referenceSource,
    samples: json(samples), results: [], summary: json(summarizeEvaluation(config.definition, [], samples.length)),
  } });
  // The request returns immediately. Progress is persisted after every example.
  void executeEvaluation(record.id, config.definition, samples, judge).catch(async () => {
    await prisma.runEvaluation.update({ where: { id: record.id }, data: { status: 'FAILED', error: 'Evaluation interrupted; start a new evaluation to retry', endedAt: new Date() } }).catch(() => {});
  });
  return { evaluationId: record.id, runId, revisionId: config.revisionId, status: 'RUNNING', referenceSource };
}

async function executeEvaluation(id: number, definition: EvaluationDefinition, samples: EvaluationSample[], judge?: Judge) {
  const results: ExampleEvaluation[] = [];
  let costNano = 0n;
  for (const sample of samples) {
    const result = await evaluateSample(definition, sample, judge);
    results.push(result);
    costNano += result.criteria.reduce((sum, c) => sum + BigInt(c.costNano ?? 0), 0n);
    await prisma.runEvaluation.update({ where: { id }, data: { results: json(results), summary: json(summarizeEvaluation(definition, results, samples.length)), costNano } });
  }
  const summary = summarizeEvaluation(definition, results);
  const status = summary.errorExamples ? 'COMPLETED_WITH_ERRORS' : results.some(e => e.criteria.some(c => c.explanation === 'Awaiting human review')) ? 'AWAITING_REVIEW' : 'COMPLETED';
  await prisma.runEvaluation.update({ where: { id }, data: { status, endedAt: new Date() } });
}

const summarySelect = { id: true, runId: true, revisionId: true, sourceId: true, status: true, referenceSource: true, summary: true, costNano: true, createdAt: true, endedAt: true, error: true } as const;
export async function listEvaluations(runId: number) {
  const rows = await prisma.runEvaluation.findMany({ where: { runId }, select: summarySelect, orderBy: { id: 'desc' }, take: 100 });
  return { evaluations: rows.map(row => ({ ...row, costNano: row.costNano.toString(), summary: row.summary as unknown as EvaluationSummary })) };
}

export async function getEvaluation(id: number, page = 1, pageSize = 20, includeSamples = false) {
  const item = await prisma.runEvaluation.findUnique({ where: { id } });
  if (!item) throw new EvaluationError('Evaluation not found', 404);
  const { samples, results, ...rest } = item;
  const all = results as unknown as ExampleEvaluation[];
  const start = (page - 1) * pageSize;
  const rows = all.slice(start, start + pageSize);
  const source = samples as unknown as EvaluationSample[];
  return { ...rest, costNano: item.costNano.toString(), definition: item.definition as unknown as EvaluationDefinition, summary: item.summary as unknown as EvaluationSummary,
    results: rows, totalExamples: source.length, processedExamples: all.length, page,
    nextPage: start + pageSize < all.length ? page + 1 : null,
    ...(includeSamples ? { samples: source.filter(s => rows.some(r => r.exampleId === s.exampleId)) } : {}),
  };
}

export async function reviewEvaluation(id: number, reviewer: string, grades: HumanGrade[]) {
  const source = await prisma.runEvaluation.findUnique({ where: { id } });
  if (!source) throw new EvaluationError('Evaluation not found', 404);
  if (source.status === 'RUNNING' || source.status === 'FAILED') throw new EvaluationError('Only finished evaluations can be reviewed', 409);
  const definition = checkedDefinition(source.definition);
  let results: ExampleEvaluation[];
  try { results = applyHumanReview(definition, source.samples as unknown as EvaluationSample[], source.results as unknown as ExampleEvaluation[], grades, reviewer); }
  catch (e) { throw new EvaluationError((e as Error).message); }
  const summary = summarizeEvaluation(definition, results);
  const { id: sourceId, createdAt, endedAt, ...data } = source;
  const item = await prisma.runEvaluation.create({ data: { ...data, sourceId,
    definition: json(definition), judgeSnapshot: source.judgeSnapshot ?? Prisma.DbNull,
    samples: json(source.samples), results: json(results), summary: json(summary), endedAt: new Date(),
    status: summary.errorExamples ? 'COMPLETED_WITH_ERRORS' : results.some(e => e.criteria.some(c => c.explanation === 'Awaiting human review')) ? 'AWAITING_REVIEW' : 'COMPLETED',
  } });
  return { evaluationId: item.id, runId: item.runId, sourceId };
}

/** Publishing is explicit: partial jobs and a different rubric never silently replace chart scores. */
export async function publishEvaluation(id: number) {
  const item = await prisma.runEvaluation.findUnique({ where: { id } });
  if (!item) throw new EvaluationError('Evaluation not found', 404);
  if (item.status === 'RUNNING' || item.status === 'FAILED') throw new EvaluationError('Only finished evaluations can be published', 409);
  const summary = item.summary as unknown as EvaluationSummary;
  if (summary.score === null) throw new EvaluationError('This evaluation has no fully scored examples');
  const definition = checkedDefinition(item.definition);
  const metrics = { metrics: {
    quality: summary.score, coverage: summary.coverage,
    ...(summary.passRate !== null ? { passRate: summary.passRate } : {}),
    ...Object.fromEntries(Object.entries(summary.criteria).filter(([, c]) => c.score !== null).map(([id, c]) => [`criterion_${id}`, c.score!])),
  }, metricLabels: Object.fromEntries(definition.criteria.map(c => [`criterion_${c.id}`, c.name])), scorer: 'scenario-evaluation', scoredAt: new Date().toISOString(), labels: {
    evaluationId: String(id), evaluationRevision: String(item.revisionId ?? 0), referenceSource: item.referenceSource,
    scoredExamples: `${summary.scoredExamples}/${summary.totalExamples}`,
  } };
  await prisma.run.update({ where: { id: item.runId }, data: { metrics: json(metrics) } });
  return { runId: item.runId, evaluationId: id, metrics };
}

export async function recoverInterruptedEvaluations() {
  await prisma.runEvaluation.updateMany({ where: { status: 'RUNNING' }, data: { status: 'FAILED', error: 'Backend restarted during grading; start a new evaluation to retry', endedAt: new Date() } });
}
