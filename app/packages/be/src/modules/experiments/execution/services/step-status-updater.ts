import { publishWS } from "@be/ws/notifier";
import { ExecutionLayer, HandlerResult } from "../types/types";
import { prisma } from "@be/db/db";
import { RunStatus, Step, HandlerType, Prisma } from "@prisma/index";
import { queueRunUpdate } from "./run-status-batch-updater";
import { ValidateErrorArraySchema } from "../types/error.types";
import { Value } from "@sinclair/typebox/value";

interface RunStep {
	step: Step;
}
type Task = ExecutionLayer["steps"][number];

export async function markStepStarted(
	runId: number,
	task: Task,
	runStep: RunStep,
) {
	if (
		runStep.step.handlerType !== HandlerType.EXIT &&
		runStep.step.handlerType !== HandlerType.ENTRY
	) {
		queueRunUpdate(runId, {
			startedSteps: 1,
		});
	}
	await prisma.runStep.update({
		where: { id: task.runStepId },
		data: {
			status: RunStatus.RUNNING,
			startedAt: new Date(),
			lockedAt: new Date(),
			lockedBy: `orchestrator-${process.pid}`,
		},
	});
	publishWS({
		type: "step:running",
		runId,
		runStepId: task.runStepId,
		stepId: task.stepId,
		exampleId: task.exampleId,
		handlerType: runStep.step.handlerType,
	});
}

export async function markStepFinished(
	runId: number,
	task: Task,
	runStep: RunStep,
	result: HandlerResult,
) {
	await prisma.runStep.update({
		where: { id: task.runStepId },
		data: {
			status: result.success ? RunStatus.COMPLETED : RunStatus.FAILED,
			endedAt: new Date(),
			output: result.data,
			duration: result.metrics.duration,

			metrics: result.metrics.custom,
			lockedAt: null,
			lockedBy: null,
			...createLLMData(runStep, result),
			outputErrors: result.outputErrors?.map((obj) => ({
				...obj,
				metadata: obj.metadata ? { ...obj.metadata } : undefined,
			})),
			outputValid: result.outputValid,
			inputErrors: result.inputErrors?.map((obj) => ({
				...obj,
				metadata: obj.metadata ? { ...obj.metadata } : undefined,
			})),
			inputValid: result.inputValid,

			generalErrors: result.generalErrors,
		},
	});

	if (result.success) {
		markStepCompleted(runId, task, result);
	} else {
		markStepFailedWithResult(runId, task, result);
	}

	if (runStep.step.handlerType === HandlerType.EXIT) {
		queueRunUpdate(runId, {
			completedExamples: result.outputValid ? 1 : 0,
			failedExamples: result.outputValid ? 0 : 1,
			errorTypes: result.outputErrors?.map((error) => error.code),
		});
	} else if (runStep.step.handlerType !== HandlerType.ENTRY) {
		queueRunUpdate(runId, {
			completedSteps: result.success ? 1 : 0,
			failedSteps: result.success ? 0 : 1,
		});
	}
}

function markStepCompleted(
	runId: number,
	task: ExecutionLayer["steps"][number],
	result: HandlerResult,
): void {
	publishWS({
		type: "step:completed",
		runId,
		runStepId: task.runStepId,
		stepId: task.stepId,
		exampleId: task.exampleId,
		metrics: {
			duration: result.metrics.duration,
			tokens: result.metrics.tokens,
			costNano: result.metrics.costNano?.toString(),
		},
		handlerType: result.handlerType,
	});
}

function markStepFailedWithResult(
	runId: number,
	task: ExecutionLayer["steps"][number],
	result: HandlerResult,
): void {
	publishWS({
		type: "step:failed",
		runId,
		runStepId: task.runStepId,
		stepId: task.stepId,
		exampleId: task.exampleId,
		errors: result.outputErrors,
		handlerType: result.handlerType,
	});
}

export async function markStepAsFailed(
	runId: number,
	task: ExecutionLayer["steps"][number],
	error: unknown,
	handlerType?: HandlerType,
) {
	await prisma.runStep.update({
		where: { id: task.runStepId },
		data: {
			status: RunStatus.FAILED,
			endedAt: new Date(),
			lockedAt: null,
			lockedBy: null,
		},
	});
	const errors = [error];
	publishWS({
		type: "step:failed",
		runId,
		runStepId: task.runStepId,
		stepId: task.stepId,
		exampleId: task.exampleId,
		errors: Value.Check(ValidateErrorArraySchema, errors)
			? errors
			: undefined,
		time: Date.now(),
		handlerType,
	});
}

function createLLMData(runStep: RunStep | null, result: HandlerResult) {
	if (!runStep) return {};
	if (runStep.step.handlerType !== HandlerType.LLM) return {};
	const llmRequest = result.custom?.llmRequest as
		| Prisma.InputJsonValue
		| undefined;
	return {
		llmData: {
			create: {
				promptTokens: result.metrics.tokens?.prompt,
				completionTokens: result.metrics.tokens?.completion,
				totalTokens: result.metrics.tokens?.total,
				costNano: result.metrics.costNano,
				llmRequest: llmRequest,
				modelVariantId: runStep.step.modelVariantId,
			},
		},
	};
}
