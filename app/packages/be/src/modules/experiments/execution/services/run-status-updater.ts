import { prisma } from "@be/db/db";
import { RunStatus } from "@prisma/index";
import { publishWS } from "@be/ws/notifier";
import { RunWithExperiment } from "./run-service";
import { ExecutionPlan } from "../types/types";
import { clearRunUpdate, queueRunUpdate } from "./run-status-batch-updater";
import {
	GeneralError,
	GeneralErrorCode,
	GeneralErrorSchema,
} from "../types/error.types";
import { GeneralErrorFactory } from "../helpers/error-factory/general-error.factory";

export function markRunCreated(
	run: RunWithExperiment,
	plan: ExecutionPlan,
): void {
	publishWS({
		type: "run:created",
		runId: run.id,
		experimentId: run.experimentId,
		totalSteps: plan.totalSteps,
	});
}

export async function markRunStarted(runId: number): Promise<void> {
	await prisma.run.update({
		where: { id: runId },
		data: { status: RunStatus.RUNNING },
	});
	publishWS({ type: "run:running", runId, time: Date.now() });
}

/**
 * Mark run as completed
 */
export async function markRunCompleted(
	runId: number,
	totalCostNano: bigint,
): Promise<void> {
	await prisma.run.update({
		where: { id: runId },
		data: {
			status: RunStatus.COMPLETED,
			endedAt: new Date(),
			totalCostNano,
		},
	});
	publishWS({ type: "run:completed", runId, time: Date.now() });
	onRunFinished(runId);
}

/**
 * Mark run as failed
 */
export async function markRunFailed(
	runId: number,
	totalCostNano: bigint,
	error: string | GeneralError,
): Promise<void> {
	const errorData =
		typeof error === "string"
			? GeneralErrorFactory.createError({
					message: error,
					code: GeneralErrorCode.UNKNOWN,
				})
			: error;
	await prisma.run.update({
		where: { id: runId },
		data: {
			status: RunStatus.FAILED,
			endedAt: new Date(),
			totalCostNano,
			error: errorData,
		},
	});
	publishWS({
		type: "run:failed",
		runId,
		time: Date.now(),
		error: errorData.message,
	});
	onRunFinished(runId);
}

export async function markRunCanceled(runId: number): Promise<void> {
	await prisma.run.update({
		where: { id: runId },
		data: {
			status: RunStatus.CANCELED,
			endedAt: new Date(),
		},
	});

	// Cancel all pending/running steps
	const updated = await prisma.runStep.updateMany({
		where: {
			runId,
			status: { in: [RunStatus.PENDING, RunStatus.RUNNING] },
		},
		data: {
			status: RunStatus.CANCELED,
			endedAt: new Date(),
		},
	});
	queueRunUpdate(runId, {
		cancelledSteps: updated.count,
	});
	publishWS({ type: "run:canceled", runId, time: Date.now() });
	onRunFinished(runId);
}

function onRunFinished(runId: number) {
	clearRunUpdate(runId);
}
