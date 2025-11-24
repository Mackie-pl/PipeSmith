import { ExecutionPlan, ExecutionStats } from "./types/types";
import * as RunService from "./services/run-service";
import * as PlanBuilder from "./services/plan-builder";
import * as StatusUpdater from "./services/run-status-updater";

/**
 * Pipeline execution orchestrator
 * Manages the complete lifecycle of experiment runs with dependency resolution
 */

/**
 * Start execution of an experiment
 */
export async function startExecution(
	experimentId: number,
): Promise<{ runId: number; plan: ExecutionPlan }> {
	const run = await RunService.createRunWithExperiment(experimentId);
	const { usingNoParallel } = await RunService.validateExperiment(run);
	const plan = await PlanBuilder.createExecutionPlan(run, usingNoParallel);

	// Create RunStep records for all steps and examples
	await RunService.createRunSteps(run.id, plan);
	StatusUpdater.markRunCreated(run, plan);
	// Start execution in background
	void RunService.executeRun(run.id, plan);
	return { runId: run.id, plan };
}

/**
 * Cancel a running experiment
 */
export async function cancelExecution(runId: number): Promise<void> {
	await RunService.cancelRun(runId);
}

/**
 * Get execution statistics for a run
 */
export async function getExecutionStats(
	runId: number,
): Promise<ExecutionStats> {
	return RunService.getExecutionStats(runId);
}
