import { ExperimentInputCreate } from "@prismabox/Experiment";
import * as Orchestrator from "./execution/orchestrator";
import {
	GeneralErrorSchema,
	ValidateErrorSchema,
} from "./execution/types/error.types";
import { Value } from "@sinclair/typebox/value";
import { prisma } from "../../db/db";
import { ValidationErrCountsObj } from "./model";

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
			runs: item.runs.map((run) => ({
				...run,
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
			_count: {
				select: { runStep: true },
			},
		},
	});

	return {
		runs,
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
		plan: result.plan,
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
