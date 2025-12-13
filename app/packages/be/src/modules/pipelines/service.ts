import {
	Step,
	PipelineVersionError,
	PipelineVersionWarning,
	HandlerType,
} from "../../../generated/prisma_client";
import { PipelineInputCreate } from "@prismabox/Pipeline";
import { PipelinesModel } from "./model";
import { Value } from "@sinclair/typebox/value";
import { LLMHandlerConfig } from "../../types/handler.config";

import { prisma } from "@be/db/db";
import { stepsSnapshotParser } from "../experiments/execution/helpers/parsers/steps-snapshot.parser";
import { OutputSchema } from "@be/types/output-schema";

// Type definition outside the class
type VersionType = "major" | "minor" | "patch";

export class PipelinesService {
	/**
	 * Generates a semantic version string for pipeline versions
	 * Format: v{major}.{minor}.{patch} with configurable bump type
	 */
	private static async generateVersionString(
		pipelineId: number,
		versionType: VersionType = "patch",
	): Promise<string> {
		const latestVersion = await prisma.pipelineVersion.findFirst({
			where: { pipelineId },
			orderBy: { createdAt: "desc" },
			select: { version: true },
		});

		if (!latestVersion) {
			return "v1.0.0";
		}

		// Extract version numbers from format "v1.2.3"
		const versionMatch = /^v(\d+)\.(\d+)\.(\d+)$/.exec(
			latestVersion.version,
		);
		if (!versionMatch) {
			return "v1.0.0";
		}

		let [, major, minor, patch] = versionMatch.map(Number);

		switch (versionType) {
			case "major":
				major += 1;
				minor = 0;
				patch = 0;
				break;
			case "minor":
				minor += 1;
				patch = 0;
				break;
			case "patch":
			default:
				patch += 1;
				break;
		}

		return `v${major}.${minor}.${patch}`;
	}

	/**
	 * Creates a snapshot of the current pipeline configuration
	 * Includes all steps with their dependencies, schemas, and handler configs
	 */
	private static async snapshotPipelineSteps(
		pipelineId: number,
	): Promise<any> {
		const steps = await prisma.step.findMany({
			where: { pipelineId },
			include: {
				dependsOn: { select: { id: true, name: true } },
				dependentOf: { select: { id: true, name: true } },
				model: { select: { id: true, name: true } },
				modelVariant: {
					select: {
						id: true,
						provider: { select: { id: true, name: true } },
						model: { select: { id: true, name: true } },
					},
				},
			},
			orderBy: { id: "asc" },
		});

		return {
			steps: steps.map((step) => ({
				id: step.id,
				name: step.name,
				handlerType: step.handlerType,
				handlerConfig: step.handlerConfig,
				inputSchema: step.inputSchema,
				outputSchema: step.outputSchema,
				layout: step.layout,
				modelId: step.modelId,
				modelVariantId: step.modelVariantId,
				model: step.model,
				modelVariant: step.modelVariant,
				dependsOn: step.dependsOn,
				dependentOf: step.dependentOf,
			})),
			snapshotAt: new Date().toISOString(),
			totalSteps: steps.length,
		};
	}

	/**
	 * Creates a new pipeline version with current step configuration
	 * This ensures reproducibility by capturing the exact state of the pipeline
	 */
	private static async createPipelineVersion(
		pipelineId: number,
		versionType: VersionType = "patch",
		errors: string[] = [],
		warnings: PipelineVersionWarning[] = [],
	) {
		const version = await this.generateVersionString(
			pipelineId,
			versionType,
		);
		const stepsSnapshot = await this.snapshotPipelineSteps(pipelineId);

		function errorGuard(
			errors: string[],
		): errors is PipelineVersionError[] {
			const validErrors = Object.values(PipelineVersionError);
			return errors.every((error) =>
				validErrors.includes(error as PipelineVersionError),
			);
		}

		const errorsGuarded = errorGuard(errors) ? errors : [];

		return await prisma.pipelineVersion.create({
			data: {
				pipelineId,
				version,
				steps: stepsSnapshot,
				errors: errorsGuarded,
				warnings,
			},
			include: {
				pipeline: { select: { id: true, name: true } },
			},
		});
	}

	/**
	 * Manually creates a pipeline version with specified version type
	 * Useful for explicit versioning when making significant changes
	 */
	static async createVersion(
		pipelineId: number,
		versionType: VersionType = "patch",
	) {
		const pipelineVersion = await this.createPipelineVersion(
			pipelineId,
			versionType,
		);

		return {
			version: pipelineVersion,
		};
	}

	static async getItems() {
		const items = await prisma.pipeline.findMany({
			include: {
				versions: {
					select: {
						id: true,
						version: true,
						createdAt: true,
						errors: true,
					},
					orderBy: { createdAt: "desc" },
					take: 1,
				},
			},
			// include: {
			//   files: true,
			// },
		});

		return {
			items,
		};
	}

	static async getItemsWithVersions() {
		const items = await prisma.pipeline.findMany({
			include: {
				versions: true,
			},
		});

		return {
			items,
		};
	}

	static async getItem(id: number) {
		const item = await prisma.pipeline.findUnique({
			where: {
				id,
			},
			include: {
				versions: {
					select: {
						id: true,
						version: true,
						createdAt: true,
						errors: true,
					},
					orderBy: { createdAt: "desc" },
				},
			},
			// include: {
			//   files: true,
			// },
		});

		return {
			item,
		};
	}

	static async getItemSteps(id: number) {
		const steps = await prisma.step.findMany({
			where: {
				pipelineId: id,
			},
			include: {
				dependsOn: { select: { id: true, name: true } },
				dependentOf: { select: { id: true, name: true } },
			},
		});

		const data = steps
			.map((step) => {
				return {
					...step,
					layout: Value.Check(PipelinesModel.Layout, step.layout)
						? step.layout
						: null,
					outputSchema: Value.Check(OutputSchema, step.outputSchema)
						? step.outputSchema
						: null,
					inputSchema: Value.Check(OutputSchema, step.inputSchema)
						? step.inputSchema
						: null,
				};
			})
			.map((step) => {
				if (step.handlerType === HandlerType.LLM) {
					return {
						...step,
						handlerConfig: Value.Check(
							LLMHandlerConfig,
							step.handlerConfig,
						)
							? step.handlerConfig
							: null,
					};
				}
				return {
					...step,
					handlerConfig: null,
				};
			});

		return {
			data,
		};
	}

	/**
	 * Gets all versions for a specific pipeline
	 * Useful for tracking pipeline evolution and selecting versions for experiments
	 */
	static async getItemVersions(id: number) {
		const versions = await prisma.pipelineVersion.findMany({
			where: {
				pipelineId: id,
			},
			orderBy: {
				createdAt: "desc",
			},
			include: {
				pipeline: {
					select: { id: true, name: true },
				},
			},
		});

		return {
			versions,
		};
	}

	static async getItemExperiments(id: number) {
		const experiments = await prisma.experiment.findMany({
			where: {
				pipelineId: id,
			},
			include: {
				pipelineVersion: {
					select: { id: true, version: true },
				},
			},
		});

		return {
			data: experiments,
		};
	}

	static async getItemLastVersion(id: number) {
		const version = await prisma.pipelineVersion.findFirst({
			where: {
				pipelineId: id,
			},
			orderBy: {
				createdAt: "desc",
			},
		});

		if (!version) {
			return {
				data: null,
			};
		}

		const data = {
			...version,
			steps: stepsSnapshotParser(version.steps),
		};

		return {
			data,
		};
	}

	static async updateSteps(
		id: number,
		{
			steps,
			versionType,
			errors,
			warnings,
		}: typeof PipelinesModel.updateStepsBody.static,
	) {
		// Get existing steps for this pipeline
		const existingSteps = await prisma.step.findMany({
			where: { pipelineId: id },
			select: { id: true },
		});

		const existingStepIds = existingSteps.map((step) => step.id);
		const providedStepIds = steps
			.filter((step) => "id" in step)
			.map((step) => step.id);

		// Delete steps that are not in the provided array
		const stepsToDelete = existingStepIds.filter(
			(id) => !providedStepIds.includes(id),
		);
		if (stepsToDelete.length > 0) {
			await prisma.step.deleteMany({
				where: {
					id: { in: stepsToDelete },
					pipelineId: id,
				},
			});
		}

		// Process each step in the body array
		const processedSteps = [];
		const nodeIdToStepMap = new Map<string, Step>();
		for (const stepData of steps) {
			if ("id" in stepData) {
				// Update existing step
				const {
					pipeline,
					model,
					modelVariant,
					dependsOnInput,
					...updateData
				} = stepData;

				// Get current dependencies for this step
				const currentStep = await prisma.step.findUnique({
					where: { id: stepData.id },
					include: { dependsOn: true },
				});

				const currentDependencyIds =
					currentStep?.dependsOn.map((dep) => dep.id) || [];
				const newDependencyIds =
					dependsOnInput?.filter((id) => typeof id === "number") ||
					[];

				// Find dependencies to disconnect (current ones not in the new list)
				const dependenciesToDisconnect = currentDependencyIds.filter(
					(currentId) => !newDependencyIds.includes(currentId),
				);

				const dependsOn = {
					connect: newDependencyIds.map((id) => ({ id })),
					disconnect: dependenciesToDisconnect.map((id) => ({ id })),
				};
				const updatedStep = await prisma.step.update({
					where: { id: stepData.id },
					include: {
						dependsOn: true,
					},
					data: {
						...updateData,
						pipelineId: id,
						modelId: model?.connect?.id,
						modelVariantId: modelVariant?.connect?.id,
						dependsOn: {
							connect: dependsOn?.connect?.map((step) => ({
								id: step.id,
							})),
							disconnect: dependsOn?.disconnect?.map((step) => ({
								id: step.id,
							})),
						},
					},
				});
				processedSteps.push(updatedStep);
			} else {
				// Create new step
				const {
					pipeline,
					nodeId,
					model,
					modelVariant,
					dependsOnInput,
					...createData
				} = stepData;
				const dependsOn = {
					connect: dependsOnInput
						?.filter((id) => typeof id === "number")
						.map((id) => ({ id })),
				};
				const newStep = await prisma.step.create({
					data: {
						...createData,
						pipelineId: id,
						modelId: model?.connect?.id,
						modelVariantId: modelVariant?.connect?.id,
						dependsOn: {
							connect: dependsOn?.connect?.map((step) => ({
								id: step.id,
							})),
						},
					},
				});
				nodeIdToStepMap.set(nodeId, newStep);
				processedSteps.push(newStep);
			}
		}

		// now, loop once again, and for each connection to new node, add it to dependsOn
		for (const stepData of steps) {
			const {
				pipeline,
				model,
				modelVariant,
				dependsOnInput,
				...updateData
			} = stepData;
			const newDependsOn = {
				connect: dependsOnInput
					?.filter((id) => typeof id === "string")
					.map((nodeId) => ({ id: nodeIdToStepMap.get(nodeId)?.id })),
			};
			if (!newDependsOn.connect) {
				newDependsOn.connect = [];
			}
			if (!newDependsOn.connect.length) continue;

			const id =
				"id" in stepData
					? stepData.id
					: nodeIdToStepMap.get(stepData.nodeId)?.id;

			await prisma.step.update({
				where: { id },
				data: {
					...updateData,
					dependsOn: newDependsOn,
				},
			});
		}

		// Automatically create a new pipeline version after steps are updated
		const pipelineVersion = await this.createPipelineVersion(
			id,
			versionType,
			errors,
			warnings,
		);

		return {
			steps: processedSteps,
			version: pipelineVersion,
		};
	}

	static async addItem(body: typeof PipelineInputCreate.static) {
		const pipeline = await prisma.pipeline.create({
			data: body,
		});

		const inputStep = await prisma.step.create({
			data: {
				name: "Input",
				pipelineId: pipeline.id,
				handlerType: "ENTRY",
				outputSchema: {},
				handlerConfig: {},
			},
		});

		// Auto-create OUTPUT step
		const outputStep = await prisma.step.create({
			data: {
				name: "Output",
				pipelineId: pipeline.id,
				handlerType: "EXIT",
				inputSchema: {},
				outputSchema: {},
				handlerConfig: { validateAgainstScenario: true },
			},
		});

		// Automatically create the first pipeline version after creation
		const pipelineVersion = await this.createPipelineVersion(pipeline.id);

		return {
			pipeline,
			version: pipelineVersion,
		};
	}

	static async deleteItem(id: number) {
		const item = await prisma.pipeline.delete({
			where: {
				id,
			},
		});

		return {
			item,
		};
	}
}
