import { prisma } from "@be/db/db";
import { RunStatus } from "@prisma/index";

export class DependencyResolver {
	/**
	 * Get outputs from dependency steps
	 */
	static async getDependencyOutputs(
		runId: number,
		dependencyStepIds: number[],
		exampleId: number,
	): Promise<Record<number, any>> {
		if (dependencyStepIds.length === 0) return {};

		const dependencyOutputs = await prisma.runStep.findMany({
			where: {
				runId,
				exampleId,
				stepId: { in: dependencyStepIds },
				status: RunStatus.COMPLETED,
			},
			select: {
				stepId: true,
				output: true,
			},
		});

		return Object.fromEntries(
			dependencyOutputs.map((dep: any) => [dep.stepId, dep.output]),
		);
	}

	/**
	 * Wait for dependency steps to complete
	 */
	static async waitForDependencies(
		runId: number,
		dependencyStepIds: number[],
		exampleId: number,
	): Promise<void> {
		if (dependencyStepIds.length === 0) return;

		while (true) {
			const pendingDeps = await prisma.runStep.count({
				where: {
					runId,
					exampleId,
					stepId: { in: dependencyStepIds },
					status: { in: [RunStatus.PENDING, RunStatus.RUNNING] },
				},
			});

			if (pendingDeps === 0) break;

			// Wait before checking again
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
	}
}
