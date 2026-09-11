import { prisma } from "@be/db/db";
import { CostProfile, HandlerType, RunStatus, SourceType } from "@prisma/index";
import {
	ExecutionContext,
	ExecutionLayer,
	ExecutionPlan,
} from "../types/types";
import { HandlerRegistry } from "../handlers";
import { DependencyResolver } from "./dependency-resolver";
import * as Updater from "./step-status-updater";
import { Value } from "@sinclair/typebox/value";
import { OutputSchema } from "@be/types/output-schema";
import { stepsSnapshotParser } from '../helpers/parsers/steps-snapshot.parser';

/**
 * Execute a single RunStep
 */
export async function executeRunStep(
	runId: number,
	task: ExecutionLayer["steps"][number],
	controller: AbortController,
	plan: ExecutionPlan,
	cache: {
		costProfiles: Map<number, CostProfile>;
	},
): Promise<{ isExit: boolean; status: RunStatus; costNano: bigint }> {
	let handlerType: HandlerType | undefined;
	try {
		// Get RunStep with full context
		const runStep = await getRunStepFromDb(task.runStepId);
		handlerType = runStep?.step.handlerType;

		if (!runStep || !handlerType) {
			throw new Error(`RunStep ${task.runStepId} not found`);
		}

		// Get example data
		const example = plan.examples.find((ex) => ex.id === task.exampleId);
		if (!example) {
			throw new Error(`Example ${task.exampleId} not found`);
		}

		// Get example with files
		const exampleWithFiles = await prisma.example.findUnique({
			where: { id: task.exampleId },
			include: { files: true },
		});

		if (!exampleWithFiles) {
			throw new Error(`Example ${task.exampleId} not found`);
		}

		// Wait for dependencies to complete
		await DependencyResolver.waitForDependencies(
			runId,
			task.dependencies,
			task.exampleId,
		);

		// Get dependency outputs
		const dependencyOutputs = await DependencyResolver.getDependencyOutputs(
			runId,
			task.dependencies,
			task.exampleId,
		);

		// Mark as running
		await Updater.markStepStarted(runId, task, runStep);

		// Create execution context
		const context: ExecutionContext = {
			runId,
			runStepId: task.runStepId,
			experimentId: plan.experimentId,
			exampleId: task.exampleId,
			stepId: task.stepId,
			cancellationToken: controller,
		};

		// Get handler and execute
		const handler = HandlerRegistry.getHandler(handlerType);

		const stepModelVariant = runStep.step.modelVariant;

		const model = await getModel(runStep, stepModelVariant, cache);

		const result = await handler.execute(
			{
				data: null,
				dependencies: dependencyOutputs,
				example: { ...exampleWithFiles, inputData: example.inputData, expectedOutput: example.expectedOutput ?? null },
				step: runStep.step,
				model,
			},
			context,
		);

		// Update RunStep with results
		await Updater.markStepFinished(runId, task, runStep, result);

		// Create assets if any
		if (result.assets) {
			for (const asset of result.assets) {
				await prisma.asset.create({
					data: {
						filename: asset.filename,
						sourceType: SourceType.LOCAL,
						mimeType: asset.mimeType,
						metadata: asset.metadata,
						runStepId: task.runStepId,
					},
				});
			}
		}
		return {
			isExit: runStep.step.handlerType === HandlerType.EXIT,
			status: result.success ? RunStatus.COMPLETED : RunStatus.FAILED,
			costNano: result.metrics.costNano ?? 0n,
		};
	} catch (error: unknown) {
		// Mark as failed
		await Updater.markStepAsFailed(runId, task, error, handlerType);
		throw error;
	}
}

/**
 * Get RunStep with model + modelVariant + provider
 */
export async function getRunStepFromDb(runStepId: number) {
	const result = await prisma.runStep.findUnique({
		where: { id: runStepId },
		include: {
			run: { select: { experiment: { select: { pipelineVersion: { select: { steps: true } } } } } },
			step: {
				include: {
					model: true,
					modelVariant: {
						include: {
							provider: {
								include: {
									keys: true,
								},
							},
							model: true,
						},
					},
				},
			},
		},
	});

	// const s = result.step;

	if (!result) return null;
	const saved = stepsSnapshotParser(result.run.experiment.pipelineVersion.steps)?.steps.find(step => step.id === result.stepId);
	if (!saved) throw new Error(`Step ${result.stepId} is missing from the pinned pipeline version`);
	const savedVariant = saved.modelVariant ? await prisma.modelVariant.findUniqueOrThrow({
		where: { id: saved.modelVariant.id }, include: { model: true, provider: { include: { keys: true } } },
	}) : null;
	result.step = {
		...result.step, handlerType: saved.handlerType, handlerConfig: saved.handlerConfig,
		inputSchema: saved.inputSchema, outputSchema: saved.outputSchema,
		modelId: saved.model?.id ?? null, model: savedVariant?.model ?? null,
		modelVariantId: savedVariant?.id ?? null, modelVariant: savedVariant,
	};

	return {
		...result,
		step: {
			...result.step,
			inputSchema: Value.Check(OutputSchema, result.step.inputSchema)
				? result.step.inputSchema
				: null,
			outputSchema: Value.Check(OutputSchema, result.step.outputSchema)
				? result.step.outputSchema
				: null,
		},
	};
}

export async function getModel(
	runStep: RunStep | null,
	stepModelVariant: StepModelVariant | null,
	cache: {
		costProfiles: Map<number, CostProfile>;
	},
) {
	if (!runStep?.step.model || !stepModelVariant) return undefined;
	if (!cache.costProfiles.get(stepModelVariant.id)) {
		const costProfileFromDb = await prisma.costProfile.findUnique({
			where: { modelVariantId: stepModelVariant.id },
		});
		console.log("costProfileFromDb", costProfileFromDb);
		if (costProfileFromDb) {
			cache.costProfiles.set(stepModelVariant.id, costProfileFromDb);
		} else {
			if (stepModelVariant.provider.isLocal) {
				cache.costProfiles.set(0, {
					id: 0,
					modelVariantId: stepModelVariant.id,
					prompt: 0n,
					completion: 0n,
					request: 0n,
					image: 0n,
					audio: 0n,
					webSearch: 0n,
					internalReasoning: 0n,
				});
			} else {
				throw new Error(
					`Cost profile not found for model variant ${stepModelVariant.id}`,
				);
			}
		}
	}
	const costProfile = cache.costProfiles.get(stepModelVariant.id);
	return {
		id: runStep.step.model.id,
		name: runStep.step.model.name,
		maxModelLen: runStep.step.model.maxModelLen ?? undefined,
		variant: stepModelVariant,
		costProfile: costProfile,
	};
}

type RunStep = Awaited<ReturnType<typeof getRunStepFromDb>>;
type StepModelVariant = NonNullable<RunStep>["step"]["modelVariant"];
