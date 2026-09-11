import { ExperimentInputCreate } from "@prismabox/Experiment";
import { Prisma } from "@prisma/index";
import * as Orchestrator from "./execution/orchestrator";
import {
	GeneralErrorSchema,
	ValidateErrorSchema,
} from "./execution/types/error.types";
import { Value } from "@sinclair/typebox/value";
import { prisma } from "../../db/db";
import { PipelinesService } from "../pipelines/service";
import { ProvidersService } from "../inference/providers/service";
import { ValidationErrCountsObj } from "./model";
import { summaryStepSelect, summarizeSteps } from './run-summary';
import { catalogPriceToNanos } from '../inference/providers/catalog-pricing';
import { validateExpectedOutput } from '../examples/validate-expected';

function executionCounters(steps: Parameters<typeof summarizeSteps>[0]) {
	const summary = summarizeSteps(steps);
	return { ...summary, failedExamples: summary.executionFailedExamples, succeededExamples: summary.executionSucceededExamples };
}

export async function getItems(
	orderBy: "lastRunAt" | "createdAt" = "lastRunAt",
	order: "asc" | "desc" = "desc",
) {
	const items = await prisma.experiment.findMany({
		include: {
			scenario: {
				select: { id: true, name: true },
			},
			pipeline: {
				select: { id: true, name: true },
			},
			pipelineVersion: {
				select: { id: true, version: true },
			},
			_count: {
				select: { runs: true },
			},
		},
		orderBy: { [orderBy]: order },
	});

	return {
		items,
	};
}

export async function getItemsWithRuns(
	orderBy: "lastRunAt" | "createdAt" = "lastRunAt",
	order: "asc" | "desc" = "desc",
	limit = 10,
) {
	const items = await prisma.experiment.findMany({
		include: {
			runs: {
				orderBy: { createdAt: "desc" },
				take: limit,
				select: {
					id: true,
					status: true,
					startedAt: true,
					endedAt: true,
					createdAt: true,
				},
			},
		},
		orderBy: { [orderBy]: order },
	});

	return {
		items,
	};
}

export async function getItem(id: number) {
	const itemBasics = await prisma.experiment.findUnique({
		where: {
			id,
		},
		select: {
			scenarioId: true,
		},
	});

	if (!itemBasics) {
		return {
			data: null,
		};
	}

	const item = await prisma.experiment.findUnique({
		where: {
			id,
		},
		include: {
			scenario: true,
			pipeline: {
				include: {
					experiments: {
						where: {
							scenarioId: itemBasics.scenarioId,
						},
						select: {
							id: true,
							pipelineVersion: {
								select: {
									id: true,
									version: true,
									createdAt: true,
								},
							},
						},
					},
				},
			},
			pipelineVersion: true,
			runs: {
				orderBy: { createdAt: "desc" },
				take: 10,
				omit: {},
				include: { runStep: { select: summaryStepSelect } },
			},
		},
	});

	if (!item) {
		return {
			data: null,
		};
	}
	// return {
	// 	data: item,
	// };
	return {
		data: {
			...item,
			runs: item.runs.map(({ runStep, ...run }) => ({
				...run,
				...executionCounters(runStep),
				error: Value.Check(GeneralErrorSchema, run.error)
					? run.error
					: null,
				validationErrorCounts: run.validationErrorCounts
					? Value.Check(
							ValidationErrCountsObj,
							run.validationErrorCounts,
						)
						? run.validationErrorCounts
						: undefined
					: undefined,
			})),
		},
	};

	// return {
	// 	item,
	// };
}

export async function getRuns(experimentId: number) {
	const runs = await prisma.run.findMany({
		where: {
			experimentId,
		},
		orderBy: { createdAt: "desc" },
		include: {
			runStep: { select: summaryStepSelect },
			_count: {
				select: { runStep: true },
			},
		},
	});

	return {
		runs: runs.map(({ runStep, ...run }) => ({ ...run, ...executionCounters(runStep) })),
	};
}

export async function getExecutionStats(experimentId: number) {
	const latestRun = await prisma.run.findFirst({
		where: { experimentId },
		orderBy: { createdAt: "desc" },
	});

	if (!latestRun) {
		return {
			stats: null,
			message: "No runs found for this experiment",
		};
	}

	const stats = await Orchestrator.getExecutionStats(latestRun.id);
	return {
		stats,
	};
}

export async function startExecution(experimentId: number) {
	const dataset = await prisma.experiment.findUniqueOrThrow({
		where: { id: experimentId }, select: { scenario: { select: { expectedOutputSchema: true, examples: { select: { id: true, expectedOutput: true } } } } },
	});
	if (!dataset.scenario.examples.length) throw new Error('Scenario has no examples. Add an example before running.');
	for (const example of dataset.scenario.examples) {
		try { validateExpectedOutput(dataset.scenario.expectedOutputSchema, example.expectedOutput); }
		catch (error) { throw new Error(`Example ${example.id}: ${(error as Error).message}`); }
	}
	// update experiment lastRunAt
	await prisma.experiment.update({
		where: {
			id: experimentId,
		},
		data: {
			lastRunAt: new Date(),
		},
	});
	const result = await Orchestrator.startExecution(experimentId);
	return {
		runId: result.runId,
		message: "Experiment execution started",
	};
}

export async function cancelExecution(runId: number) {
	await Orchestrator.cancelExecution(runId);
	return {
		runId,
		message: "Execution cancelled",
	};
}

export async function deleteRun(runId: number) {
	await prisma.run.delete({
		where: {
			id: runId,
		},
	});
	return {
		runId,
		message: "Run deleted",
	};
}

export async function getRunStatus(runId: number) {
	const stats = await Orchestrator.getExecutionStats(runId);
	return {
		runId,
		stats,
	};
}

/**
 * Store quality scores for a finished run.
 *
 * Whole-value replace, not a merge: a scorer re-run with changed ground truth
 * has to be able to *remove* a metric, and a merge would leave the old number
 * sitting in the chart looking current.
 */
export async function setRunMetrics(runId: number, metrics: unknown) {
	const run = await prisma.run.update({
		where: { id: runId },
		data: {
			// `Prisma.DbNull` clears the column; passing plain `null` would be
			// read as the JSON value null and still count as "scored".
			metrics:
				metrics === null
					? Prisma.DbNull
					: (metrics as Prisma.InputJsonValue),
		},
		select: { id: true, metrics: true },
	});
	return { runId: run.id, metrics: run.metrics };
}

/**
 * Run a scenario against another model, from a model name alone.
 *
 * Four steps that were previously only ever done together by an external script:
 * pin the model if it is not pinned, point the pipeline's LLM step at it, mint a
 * PipelineVersion (the model lives in that snapshot — `Experiment.paramOverrides`
 * is never read at execution, so a version per model is what keeps results
 * attributable), then create and start the experiment.
 *
 * It lives here rather than in the frontend because every one of those steps has
 * a trap in it: relation connects instead of raw ids, a whole-graph PUT that
 * deletes any step left out, and cost profiles that must be pinned in nanos or
 * the run reports as free.
 */
export async function runWithModel(params: {
	scenarioId: number;
	modelName: string;
	pipelineId?: number;
	providerId?: number;
	name?: string;
}) {
	const { scenarioId, modelName } = params;

	const pipelineId = params.pipelineId ?? (await resolvePipeline(scenarioId));
	const steps = await prisma.step.findMany({
		where: { pipelineId },
		include: { dependsOn: { select: { id: true } } },
	});
	const llmStep = steps.find((step) => step.handlerType === "LLM");
	if (!llmStep) {
		throw new Error(
			`Pipeline ${pipelineId} has no LLM step to point at a model`,
		);
	}

	// Provider: the caller's, else whoever serves the model this pipeline is
	// already using — that is the provider whose catalog produced this setup.
	const providerId =
		params.providerId ??
		(
			await prisma.modelVariant.findUnique({
				where: { id: llmStep.modelVariantId ?? -1 },
				select: { providerId: true },
			})
		)?.providerId;
	if (!providerId) {
		throw new Error(
			"No provider to pin from: pass providerId, or point the pipeline's LLM " +
				"step at a pinned model first",
		);
	}

	const variant = await ensurePinnedModel(providerId, modelName);

	/**
	 * Models without `structured_outputs` must not be asked for strict
	 * json_schema — the provider errors instead of attempting the task. Sending
	 * them `json-object` measures extraction rather than schema support.
	 */
	const schemaType = variant.supportedParameters.includes("structured_outputs")
		? "node-output-schema"
		: "json-object";

	const payload = steps.map((step) => ({
		id: step.id,
		name: step.name ?? undefined,
		handlerType: step.handlerType,
		inputSchema: (step.inputSchema ?? {}) as Prisma.InputJsonValue,
		outputSchema: (step.outputSchema ?? {}) as Prisma.InputJsonValue,
		handlerConfig:
			step.id === llmStep.id
				? ({
						...((step.handlerConfig as Record<string, unknown>) ?? {}),
						schemaType,
					} as Prisma.InputJsonValue)
				: ((step.handlerConfig ?? {}) as Prisma.InputJsonValue),
		layout: (step.layout ?? undefined) as Prisma.InputJsonValue | undefined,
		...(step.id === llmStep.id
			? {
					model: { connect: { id: variant.modelId } },
					modelVariant: { connect: { id: variant.id } },
				}
			: {}),
		dependsOnInput: step.dependsOn.map((dep) => dep.id),
	}));

	const { version } = await PipelinesService.updateSteps(pipelineId, {
		steps: payload as never,
		versionType: "minor",
		errors: [],
		warnings: [],
	});
	if (!version?.id) {
		throw new Error("Retargeting the pipeline produced no version");
	}

	const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
	const experiment = await addItem({
		name: params.name ?? `${modelName} — ${stamp}`,
		scenario: { connect: { id: scenarioId } },
		pipeline: { connect: { id: pipelineId } },
		pipelineVersion: { connect: { id: version.id } },
	} as never);
	const run = await startExecution(experiment.item.id);

	return {
		experimentId: experiment.item.id,
		runId: run?.runId ?? null,
		pipelineId,
		pipelineVersionId: version.id,
		modelName,
		modelVariantId: variant.id,
		schemaType,
	};
}

/**
 * The pipeline to retarget when the caller did not name one: the one the most
 * recent experiment used, so "run another model" means "the same setup as last
 * time". Falls back to the scenario's only pipeline, and refuses to guess
 * between several.
 */
async function resolvePipeline(scenarioId: number): Promise<number> {
	const lastExperiment = await prisma.experiment.findFirst({
		where: { scenarioId },
		orderBy: { createdAt: "desc" },
		select: { pipelineId: true },
	});
	if (lastExperiment) return lastExperiment.pipelineId;

	const pipelines = await prisma.pipeline.findMany({
		where: { scenarioId },
		select: { id: true },
	});
	if (pipelines.length === 1) return pipelines[0]!.id;
	throw new Error(
		pipelines.length === 0
			? `Scenario ${scenarioId} has no pipeline to run`
			: `Scenario ${scenarioId} has ${pipelines.length} pipelines; say which one to use`,
	);
}

/**
 * The pinned ModelVariant for a model name, pinning it from the provider's
 * catalog if it is missing.
 *
 * Cost is the reason this pins from the catalog rather than creating a bare
 * variant: a variant without a CostProfile runs perfectly well and reports
 * `costNano: 0`, which puts the model at the origin of every cost chart. Prices
 * arrive as decimal USD per token and are stored in nanos.
 */
export async function ensurePinnedModel(providerId: number, modelName: string) {
	const existing = await prisma.modelVariant.findFirst({
		where: { providerId, model: { name: modelName } },
	});
	if (existing) return existing;
	const provider = await ProvidersService.getItem(providerId);
	if (!provider?.allowModelSearch) throw new Error('Catalog model search is disabled for this provider.');

	const catalog = await ProvidersService.getModels(providerId);
	const entry = catalog.find((model) => model.id === modelName);
	if (!entry) {
		throw new Error(
			`"${modelName}" is not in this provider's catalog — check the exact slug`,
		);
	}

	const toNanos = catalogPriceToNanos;
	const pricing = entry.pricing ?? {};
	const prompt = provider.isLocal ? 0 : toNanos(pricing.prompt, true);
	const completion = provider.isLocal ? 0 : toNanos(pricing.completion, true);

	await ProvidersService.addModel(providerId, {
		modelNameId: entry.id,
		maxModelLen: entry.context_length ?? entry.max_model_len ?? 0,
		inputModalities: entry.architecture?.input_modalities ?? [],
		outputModalities: entry.architecture?.output_modalities ?? [],
		supportedParameters: entry.supported_parameters ?? [],
		costProfile: {
			prompt,
			completion,
			request: toNanos(pricing.request),
			image: toNanos(pricing.image),
			audio: toNanos(pricing.audio),
			webSearch: toNanos(pricing.web_search),
			internalReasoning: toNanos(pricing.internal_reasoning),
		},
		isFree: prompt === 0 && completion === 0,
	});

	const pinned = await prisma.modelVariant.findFirst({
		where: { providerId, model: { name: modelName } },
	});
	if (!pinned) throw new Error(`Pinning "${modelName}" did not produce a variant`);
	return pinned;
}

/** The model an experiment ran, read off its PipelineVersion snapshot.
 *  The snapshot is the only record of what a run actually used - the live Step
 *  has since been retargeted by whatever ran next. */
function modelNameFromSnapshot(steps: unknown): string | null {
	const list = (steps as { steps?: unknown[] } | null)?.steps;
	if (!Array.isArray(list)) return null;
	for (const step of list) {
		const variant = (step as { modelVariant?: { model?: { name?: unknown } } })
			?.modelVariant;
		const name = variant?.model?.name;
		if (typeof name === "string") return name;
	}
	return null;
}

/**
 * Every run with its cost, status and published metrics - one query behind the
 * comparison view. Scoped to a scenario, or all of them when `scenarioId` is
 * omitted, so the comparisons index can group without a request per scenario.
 *
 * Cost comes from the platform (it billed the calls), quality comes from
 * whatever wrote to `metrics`; a run that nobody scored comes back with
 * `metrics: null` and is charted as cost-only rather than dropped, because
 * "expensive and unscored" is a state worth seeing.
 */
export async function getScoredRuns(scenarioId?: number) {
	const runs = await prisma.run.findMany({
		where:
			scenarioId === undefined ? {} : { experiment: { scenarioId } },
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			status: true,
			createdAt: true,
			endedAt: true,
			startedAt: true,
			runStep: { select: summaryStepSelect },
			totalCostNano: true,
			totalExamples: true,
			succeededExamples: true,
			failedExamples: true,
			metrics: true,
			experiment: {
				select: {
					id: true,
					name: true,
					scenario: { select: { id: true, name: true } },
					pipelineVersion: { select: { id: true, version: true, steps: true } },
				},
			},
		},
	});

	return {
		runs: runs.map(({ experiment, runStep, ...run }) => ({
			...run,
			...executionCounters(runStep),
			durationMs: run.endedAt ? run.endedAt.getTime() - run.startedAt.getTime() : null,
			experimentId: experiment.id,
			experimentName: experiment.name,
			scenarioId: experiment.scenario.id,
			scenarioName: experiment.scenario.name,
			pipelineVersionId: experiment.pipelineVersion.id,
			pipelineVersion: experiment.pipelineVersion.version,
			modelName: modelNameFromSnapshot(experiment.pipelineVersion.steps),
		})),
	};
}

export async function getRunDetails(
	runId: number,
	selectedExamples?: number[],
) {
	const item = await prisma.run.findUnique({
		where: {
			id: runId,
		},
		include: {
			runStep: {
				include: {
					llmData: true,
					step: { select: { handlerType: true } },
				},
				where: {
					exampleId: {
						in: selectedExamples,
					},
					// step: {
					// 	handlerType: "EXIT",
					// },
				},
			},
		},
	});

	if (item) {
		return {
			item: {
				...item,
				// runStep: [],
				runStep: item.runStep.map((step) => ({
					...step,
					outputErrors: step.outputErrors
						.map((obj) => {
							// Type guard: Check if obj matches schema
							if (Value.Check(ValidateErrorSchema, obj)) {
								return obj; // Now TypeScript knows it's ValidateError
							}
							// Invalid data - skip or throw
							console.log("Invalid error format:", obj);
							return null;
						})
						.filter((obj) => obj !== null),
					generalErrors: step.generalErrors
						.map((obj) => {
							// Type guard: Check if obj matches schema
							if (Value.Check(GeneralErrorSchema, obj)) {
								return obj; // Now TypeScript knows it's GeneralError
							}
							return null;
						})
						.filter((obj) => obj !== null),
				})),
			},
		};
	}

	throw new Error("Run not found");
}

export async function getRunResults(runId: number, options: {
  page?: number; pageSize?: number; selectedExamples?: string; includeInput?: boolean; includeLlmRequest?: boolean;
} = {}) {
  const run = await prisma.run.findUniqueOrThrow({ where: { id: runId }, select: { id: true, status: true, totalExamples: true } });
  const page = options.page ?? 1;
  const pageSize = options.pageSize ?? 20;
  const ids = options.selectedExamples?.split(',').map(Number);
  if (ids?.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error('Invalid example IDs');
  const where = { runId, ...(ids ? { exampleId: { in: ids } } : {}) };
  const all = await prisma.runStep.findMany({ where, select: { exampleId: true }, distinct: ['exampleId'], orderBy: { exampleId: 'asc' } });
  const selected = all.slice((page - 1) * pageSize, page * pageSize).map(s => s.exampleId);
  const steps = await prisma.runStep.findMany({
    where: { runId, exampleId: { in: selected } }, orderBy: { id: 'asc' },
    select: {
      ...summaryStepSelect, id: true,
      // ENTRY output contains the entire input envelope; never fetch it by default.
      output: false,
    },
  });
  const outputs = await prisma.runStep.findMany({
    where: { runId, exampleId: { in: selected }, step: { handlerType: { in: ['EXIT', 'LLM'] } } },
    select: { id: true, exampleId: true, output: true, step: { select: { handlerType: true } } }, orderBy: { id: 'asc' },
  });
  const inputs = options.includeInput ? await prisma.runStep.findMany({ where: { runId, exampleId: { in: selected }, step: { handlerType: 'ENTRY' } }, select: { exampleId: true, output: true } }) : [];
  const requests = options.includeLlmRequest ? await prisma.runStep.findMany({ where: { runId, exampleId: { in: selected }, llmData: { isNot: null } }, select: { exampleId: true, llmData: { select: { llmRequest: true } } } }) : [];
  return {
    runId, status: run.status, page, pageSize, totalExamples: all.length,
    nextPage: page * pageSize < all.length ? page + 1 : null,
    costUnit: 'nanoUSD', durationUnit: 'ms',
    examples: selected.map(exampleId => {
      const group = steps.filter(s => s.exampleId === exampleId);
      const candidates = outputs.filter(s => s.exampleId === exampleId);
      const output = candidates.find(s => s.step.handlerType === 'EXIT' && s.output !== null) ?? candidates.filter(s => s.step.handlerType === 'LLM').at(-1);
      return {
        exampleId, output: output?.output ?? null, ...summarizeSteps(group),
        durationMs: group.reduce((sum, s) => sum + (s.duration ?? 0), 0),
        status: group.some(s => s.status === 'FAILED') ? 'FAILED' : group.every(s => s.status === 'COMPLETED') ? 'COMPLETED' : run.status,
        ...(options.includeInput ? { inputData: (inputs.find(e => e.exampleId === exampleId)?.output as { inputData?: unknown } | null)?.inputData ?? null } : {}),
        ...(options.includeLlmRequest ? { llmRequests: requests.filter(s => s.exampleId === exampleId).map(s => s.llmData?.llmRequest) } : {}),
      };
    }),
  };
}

export async function createWithNewPipelineVersion(
	experimentId: number,
	{ name }: { name?: string },
) {
	const experiment = await prisma.experiment.findUnique({
		where: {
			id: experimentId,
		},
		include: {
			pipeline: {
				include: {
					versions: true,
				},
			},
		},
	});

	if (!experiment) {
		throw new Error("Experiment not found");
	}

	const latestVersion = experiment.pipeline.versions.sort((a, b) => {
		return b.createdAt.getTime() - a.createdAt.getTime();
	})[0];

	const newExperiment = await prisma.experiment.create({
		data: {
			pipelineVersionId: latestVersion.id,
			scenarioId: experiment.scenarioId,
			pipelineId: experiment.pipelineId,
			name: name ?? experiment.name,
			exampleSelector: experiment.exampleSelector ?? undefined,
			paramOverrides: experiment.paramOverrides ?? undefined,
		},
	});

	return {
		data: newExperiment,
	};
}

export async function addItem(body: typeof ExperimentInputCreate.static) {
	const item = await prisma.experiment.create({
		data: body,
		include: {
			scenario: {
				select: { id: true, name: true },
			},
			pipeline: {
				select: { id: true, name: true },
			},
			pipelineVersion: {
				select: { id: true, version: true },
			},
		},
	});

	return {
		item,
	};
}

export async function deleteItem(id: number) {
	const item = await prisma.experiment.delete({
		where: {
			id,
		},
	});

	return {
		item,
	};
}

export async function deleteAllRuns(experimentId: number) {
	await prisma.run.deleteMany({
		where: {
			experimentId,
		},
	});
	return {
		experimentId,
		message: "All runs deleted",
	};
}
