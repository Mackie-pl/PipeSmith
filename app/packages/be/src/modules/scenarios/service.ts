import { Prisma } from "@prisma/client";
import { status } from "elysia";
import type { EvaluationScenarioModel } from "./model";
import { ScenarioInputUpdate } from "@prismabox/Scenario";
import { Value } from "@sinclair/typebox/value";
import { prisma } from "@be/db/db";
import { OutputSchema } from "@be/types/output-schema";

type ScenarioWithRelations = Prisma.ScenarioGetPayload<{
	include: { examples: { include: { files: true } } };
}>;

export abstract class ScenarioService {
	/**
	 * Get all evaluation scenarios with optional counts of related entities
	 */
	static async getScenarios(includeCount = false) {
		const scenarios = await prisma.scenario.findMany({
			orderBy: {
				createdAt: "desc",
			},
			...(includeCount && {
				include: {
					_count: {
						select: {
							examples: true,
							experiments: true,
							pipelines: true,
						},
					},
				},
			}),
		});

		return scenarios as ScenarioWithRelations[];
	}

	static async getScenariosWithExamples() {
		const scenarios = await prisma.scenario.findMany({
			orderBy: {
				createdAt: "desc",
			},
			include: {
				examples: {
					include: {
						files: true,
					},
					take: 5,
				},
			},
		});
		console.log(
			"aaa",
			scenarios.map((scenario) => scenario.expectedOutputSchema),
		);

		return {
			data: scenarios.map((scenario) => ({
				...scenario,
				expectedOutputSchema: Value.Check(
					OutputSchema,
					scenario.expectedOutputSchema,
				)
					? scenario.expectedOutputSchema
					: null,
			})),
		};

		// type is enum here, it doesent exist in json schema!!
	}

	static async getScenariosWithExampleCount() {
		const scenarios = await prisma.scenario.findMany({
			orderBy: {
				createdAt: "desc",
			},
			include: {
				_count: {
					select: {
						examples: true,
					},
				},
			},
		});

		return scenarios;
	}

	/**
	 * Get a single evaluation scenario by ID
	 */
	static async getScenario(id: number) {
		const scenario = await prisma.scenario.findUnique({
			where: { id },
		});

		if (!scenario) {
			throw status(404, "Evaluation scenario not found");
		}

		// return scenario as ScenarioWithRelations;
		return {
			item: {
				...scenario,
				expectedOutputSchema: Value.Check(
					OutputSchema,
					scenario.expectedOutputSchema,
				)
					? scenario.expectedOutputSchema
					: null,
			},
		};
	}

	static async getScenarioWithExamples(id: number) {
		const scenario = await prisma.scenario.findUnique({
			where: { id },
			include: {
				examples: {
					include: {
						files: true,
					},
				},
			},
		});

		if (!scenario) {
			throw status(404, "Evaluation scenario not found");
		}

		// return scenario as ScenarioWithRelations;
		return {
			item: {
				...scenario,
				expectedOutputSchema: Value.Check(
					OutputSchema,
					scenario.expectedOutputSchema,
				)
					? scenario.expectedOutputSchema
					: null,
			},
		};
	}

	/**
	 * Create a new evaluation scenario
	 */
	static async createScenario(data: EvaluationScenarioModel.createBody) {
		try {
			const scenario = await prisma.scenario.create({
				data: {
					name: data.name,
				},
			});

			return scenario as ScenarioWithRelations;
		} catch (error: any) {
			if (error.code === "P2002") {
				throw status(409, "A scenario with this name already exists");
			}
			throw status(500, "Failed to create evaluation scenario");
		}
	}

	/**
	 * Update an existing evaluation scenario
	 */
	static async updateScenario(
		id: number,
		data: typeof ScenarioInputUpdate.static,
	) {
		try {
			// Check if scenario exists
			const existingScenario = await prisma.scenario.findUnique({
				where: { id },
			});

			if (!existingScenario) {
				throw status(404, "Evaluation scenario not found");
			}

			const scenario = await prisma.scenario.update({
				where: { id },
				data,
			});

			return scenario as ScenarioWithRelations;
		} catch (error: any) {
			if (error.status) {
				throw error; // Re-throw status errors
			}
			if (error.code === "P2002") {
				throw status(409, "A scenario with this name already exists");
			}
			throw status(500, "Failed to update evaluation scenario");
		}
	}

	/**
	 * Delete an evaluation scenario
	 * This will cascade delete all related examples, runs, and steps
	 */
	static async deleteScenario(id: number) {
		try {
			// Check if scenario exists
			const existingScenario = await prisma.scenario.findUnique({
				where: { id },
			});

			if (!existingScenario) {
				throw status(404, "Evaluation scenario not found");
			}

			await prisma.scenario.delete({
				where: { id },
			});

			return {
				message: "Evaluation scenario deleted successfully",
			};
		} catch (error: any) {
			if (error.status) {
				throw error; // Re-throw status errors
			}
			throw status(500, "Failed to delete evaluation scenario");
		}
	}
}
