/**
 * Run one scenario across many models.
 *
 * Deliberately sequential. Retargeting mutates the shared pipeline's steps
 * before minting a version, so two concurrent sweeps would interleave and
 * mis-attribute models. Each Experiment does pin its own PipelineVersion
 * snapshot, so results stay correct as long as the sweep runs one at a time.
 */

import type { Client } from "./client";
import { retargetModel, type LLMStepOptions } from "./pipeline";

export interface SweepTarget {
	variantId: number;
	modelId: number;
	modelName: string;
	/** Models lacking `structured_outputs` must not be asked for strict
	 *  json_schema, or the provider errors instead of attempting the task. */
	schemaType?: LLMStepOptions["schemaType"];
}

export interface SweepRun {
	modelName: string;
	variantId: number;
	versionId: number | null;
	experimentId: number | null;
	runId: number | null;
	status: "started" | "failed";
	detail?: string;
}

export interface RunStats {
	runId: number;
	status: string;
	totalSteps: number;
	completedSteps: number;
	failedSteps: number;
	pendingSteps: number;
	runningSteps: number;
	totalCostNano: string;
	totalTokens: number;
}

const TERMINAL = new Set(["COMPLETED", "FAILED", "CANCELED"]);

export async function getRunStats(
	client: Client,
	runId: number,
): Promise<RunStats> {
	const response = await client.get<{ runId: number; stats: RunStats }>(
		`/experiments/runs/${runId}/status`,
	);
	return { ...response.stats, runId };
}

export interface SweepOptions {
	pipelineId: number;
	scenarioId: number;
	targets: SweepTarget[];
	/** Prefix for generated experiment names; the model slug is appended. */
	namePrefix?: string;
}

export async function sweepModels(
	client: Client,
	options: SweepOptions,
): Promise<SweepRun[]> {
	const { pipelineId, scenarioId, targets, namePrefix = "sweep" } = options;
	const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
	const results: SweepRun[] = [];

	for (const target of targets) {
		try {
			const { versionId } = await retargetModel(
				client,
				pipelineId,
				target.variantId,
				target.modelId,
				target.schemaType,
			);

			const response = await client.post<{
				experiment?: { id: number };
				run?: { runId: number };
			}>("/experiments/create-and-run", {
				name: `${namePrefix} ${stamp} — ${target.modelName}`,
				scenario: { connect: { id: scenarioId } },
				pipeline: { connect: { id: pipelineId } },
				pipelineVersion: { connect: { id: versionId } },
			});

			results.push({
				modelName: target.modelName,
				variantId: target.variantId,
				versionId,
				experimentId: response?.experiment?.id ?? null,
				runId: response?.run?.runId ?? null,
				status: "started",
			});
		} catch (error) {
			results.push({
				modelName: target.modelName,
				variantId: target.variantId,
				versionId: null,
				experimentId: null,
				runId: null,
				status: "failed",
				detail: error instanceof Error ? error.message : String(error),
			});
		}
	}

	return results;
}

export interface WaitOptions {
	pollIntervalMs?: number;
	timeoutMs?: number;
	/** Called after each poll, for progress reporting by the CLI. Core code
	 *  never prints; presentation is the caller's job. */
	onPoll?: (stats: RunStats[]) => void;
}

/** Block until every run reaches a terminal state, or the timeout elapses. */
export async function waitForRuns(
	client: Client,
	runIds: number[],
	options: WaitOptions = {},
): Promise<RunStats[]> {
	const { pollIntervalMs = 4000, timeoutMs = 30 * 60_000, onPoll } = options;
	const deadline = Date.now() + timeoutMs;

	for (;;) {
		const stats = await Promise.all(
			runIds.map((runId) =>
				getRunStats(client, runId).catch(
					(): RunStats => ({
						runId,
						status: "UNKNOWN",
						totalSteps: 0,
						completedSteps: 0,
						failedSteps: 0,
						pendingSteps: 0,
						runningSteps: 0,
						totalCostNano: "0",
						totalTokens: 0,
					}),
				),
			),
		);
		onPoll?.(stats);

		if (stats.every((s) => TERMINAL.has(s.status))) return stats;
		if (Date.now() > deadline) {
			throw new Error(
				`Timed out after ${Math.round(timeoutMs / 1000)}s waiting for runs ` +
					`${runIds.join(", ")}; last statuses: ${stats
						.map((s) => `${s.runId}=${s.status}`)
						.join(", ")}`,
			);
		}
		await Bun.sleep(pollIntervalMs);
	}
}
