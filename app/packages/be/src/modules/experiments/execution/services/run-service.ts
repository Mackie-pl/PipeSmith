import { CostProfile, Prisma, RunStatus } from "@prisma/index";
import { stepsSnapshotParser } from "../helpers/parsers/steps-snapshot.parser";
import { clearBaseUrl, errorMessage, notEmpty } from "@be/helpers";
import { MyError } from "@be/error-handling";
import { ExecutionPlan, ExecutionStats } from "../types/types";
import { prisma } from "@be/db/db";
import * as StatusUpdater from "./run-status-updater";
import * as StepExecutor from "./step-executor";
import { summaryStepSelect, summarizeSteps } from '../../run-summary';

const activeRuns = new Map<number, AbortController>();

export async function validateExperiment(run: RunWithExperiment) {
	// basic validation of experiment
	try {
		// first, check if there are no errors in the pipeline version
		if (run.experiment.pipelineVersion.errors.length > 0) {
			throw new Error("Pipeline version has errors");
		}

		// now, lets see if any model variants forces no-parallel

		const steps = stepsSnapshotParser(run.experiment.pipelineVersion.steps);
		if (!steps) {
			throw new Error("Steps not found");
		}

		let usingNoParallel = false;

		const modelVariantIds = steps.steps
			.map((step) => step.modelVariant?.id)
			.filter(notEmpty);

		const providers = await prisma.provider.findMany({
			where: {
				models: {
					some: {
						id: {
							in: modelVariantIds,
						},
					},
				},
			},
			include: {
				models: true,
			},
		});

		// check if every model variant required for step is found in providers
		const everyModelVariantFound = modelVariantIds.every((id) =>
			providers.some((p) => p.models.some((m) => m.id === id)),
		);

		if (!everyModelVariantFound) {
			const pipelineId = run.experiment.pipelineVersion.pipelineId;
			const id = pipelineId.toString();
			const suggestion = {
				label: "Fix it in pipeline builder",
				url: `/pipelines/${id}/builder`,
			};
			const message = `Not all model variants found for currently run experiment.`;
			throw new MyError({
				message,
				status: 500,
				suggestions: [suggestion],
			});
		}

		for (const provider of providers) {
			if (!provider.baseUrl) {
				throw new Error(`Provider ${provider.name} has no base URL`);
			}
			const baseUrl = clearBaseUrl(provider.baseUrl);
			if (provider.pingPath) {
				await fetch(baseUrl + provider.pingPath).catch(() => {
					throw new Error(
						`Provider ${provider.name} is not available`,
					);
				});
			}
		}

		if (providers.some((p) => p.noParallel)) usingNoParallel = true;

		return { usingNoParallel };
	} catch (error: unknown) {
		const msg = errorMessage(error);
		await StatusUpdater.markRunFailed(run.id, 0n, msg);
		throw error;
	}
}

export async function createRunWithExperiment(experimentId: number) {
	// TODO take into account example selector
	const experimentExamplesCount = await prisma.example.count({
		where: {
			scenario: {
				experiments: {
					some: {
						id: experimentId,
					},
				},
			},
		},
	});
	const pipelineVersion = await prisma.pipelineVersion.findFirst({
		where: {
			experiments: {
				some: { id: experimentId },
			},
		},
	});
	if (!pipelineVersion) {
		throw new Error("Pipeline version not found");
	}
	const steps = stepsSnapshotParser(pipelineVersion.steps);
	if (!steps) {
		throw new Error("Steps not found");
	}
	const actionableStepsPerExample = steps.steps.length - 2;
	return await prisma.run.create({
		data: {
			experimentId,
			status: RunStatus.PENDING,
			startedAt: new Date(),
			totalExamples: experimentExamplesCount,
			totalSteps: experimentExamplesCount * actionableStepsPerExample,
		},
		include: {
			experiment: {
				include: {
					scenario: {
						include: {
							examples: {
								include: {
									files: true,
								},
							},
						},
					},
					pipelineVersion: true,
				},
			},
		},
	});
}

/**
 * Create RunStep records for the execution plan
 */
export async function createRunSteps(
	runId: number,
	plan: ExecutionPlan,
): Promise<void> {
	await prisma.run.update({ where: { id: runId }, data: {
		evaluationDataset: JSON.parse(JSON.stringify(plan.examples)),
	} });
	const runStepsData: Prisma.RunStepCreateManyInput[] = [];

	for (const layer of plan.layers) {
		for (const task of layer.steps) {
			runStepsData.push({
				runId,
				stepId: task.stepId,
				exampleId: task.exampleId,
				status: RunStatus.PENDING,
				scheduledAt: new Date(),
				attempt: 0,
			});
		}
	}

	await prisma.runStep.createMany({
		data: runStepsData,
	});

	// Update plan with actual RunStep IDs
	const createdRunSteps = await prisma.runStep.findMany({
		where: { runId },
		select: { id: true, stepId: true, exampleId: true },
	});

	const runStepMap = new Map(
		createdRunSteps.map((rs) => [`${rs.stepId}-${rs.exampleId}`, rs.id]),
	);

	for (const layer of plan.layers) {
		for (const task of layer.steps) {
			task.runStepId =
				runStepMap.get(`${task.stepId}-${task.exampleId}`) ?? 0;
		}
	}
}

/**
 * Execute the run layer by layer
 */
export async function executeRun(
	runId: number,
	plan: ExecutionPlan,
): Promise<void> {
	const controller = new AbortController();
	const cache = {
		costProfiles: new Map<number, CostProfile>(),
	};
	activeRuns.set(runId, controller);
	let completedExitSteps = 0;
	let totalCostNano = 0n;
	// let failedExitSteps = 0;

	try {
		// Mark run as running
		await StatusUpdater.markRunStarted(runId);

		// Execute layers sequentially, steps within layers in parallel
		for (const layer of plan.layers) {
			if (controller.signal.aborted) break;

			const layerPromises = layer.steps.map((task) =>
				StepExecutor.executeRunStep(
					runId,
					task,
					controller,
					plan,
					cache,
				),
			);
			const results = await Promise.all(layerPromises);
			for (const result of results) {
				totalCostNano += result.costNano;
				if (result.isExit) {
					if (result.status === RunStatus.COMPLETED) {
						completedExitSteps++;
						// } else {
						// 	failedExitSteps++;
					}
				}
			}
		}

		// Mark run as completed if not cancelled
		if (!controller.signal.aborted) {
			if (completedExitSteps > 0) {
				await StatusUpdater.markRunCompleted(runId, totalCostNano);
			} else {
				await StatusUpdater.markRunFailed(
					runId,
					totalCostNano,
					"No examples completed successfully",
				);
			}
		}
	} catch (error) {
		await StatusUpdater.markRunFailed(
			runId,
			totalCostNano,
			error instanceof Error ? error.message : "Unknown error",
		);
	} finally {
		activeRuns.delete(runId);
	}
}

export async function cancelRun(runId: number) {
	const controller = activeRuns.get(runId);
	if (controller) {
		controller.abort();
		activeRuns.delete(runId);
	}
	await StatusUpdater.markRunCanceled(runId);
}

// TODO do we even need this?
export async function getExecutionStats(
	runId: number,
): Promise<ExecutionStats> {
	const run = await prisma.run.findUnique({
		where: { id: runId },
		include: {
			runStep: {
				select: summaryStepSelect,
			},
		},
	});

	if (!run) {
		throw new Error(`Run ${runId} not found`);
	}

	const steps = run.runStep;
	const totalSteps = steps.length;
	const completedSteps = steps.filter(
		(s) => s.status === RunStatus.COMPLETED,
	).length;
	const failedSteps = steps.filter(
		(s) => s.status === RunStatus.FAILED,
	).length;
	const pendingSteps = steps.filter(
		(s) => s.status === RunStatus.PENDING,
	).length;
	const runningSteps = steps.filter(
		(s) => s.status === RunStatus.RUNNING,
	).length;

	// const totalTokens = steps.reduce(
	// 	(sum, s) => sum + (s. ?? 0),
	// 	0,
	// );
	// const totalCostMicro = steps.reduce(
	// 	(sum, s) => sum + (s.costMicro ?? 0),
	// 	0,
	// );

	return {
		runId,
		status: run.status,
		startedAt: run.startedAt,
		endedAt: run.endedAt ?? undefined,
		duration: run.endedAt
			? run.endedAt.getTime() - run.startedAt.getTime()
			: undefined,
		totalSteps,
		completedSteps,
		failedSteps,
		pendingSteps,
		runningSteps,
		totalExamples: run.totalExamples,
		...summarizeSteps(steps),
	};
}

export type RunWithExperiment = NonNullable<
	Awaited<ReturnType<typeof createRunWithExperiment>>
>;
