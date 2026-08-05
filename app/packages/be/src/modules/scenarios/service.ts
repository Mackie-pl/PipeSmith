import { Prisma } from "@prisma/client";
import { status } from "elysia";
import type { EvaluationScenarioModel } from "./model";
import { ScenarioInputUpdate } from "@prismabox/Scenario";
import { Value } from "@sinclair/typebox/value";
import { prisma } from "@be/db/db";
import {
	OutputSchema,
	explainOutputSchemaProblems,
} from "@be/types/output-schema";

type ScenarioWithRelations = Prisma.ScenarioGetPayload<{
	include: { examples: { include: { files: true } } };
}>;

/** How many validation errors to report before truncating - a deeply wrong
 *  schema can produce hundreds, and the first few identify the problem. */
const MAX_SCHEMA_ERRORS = 10;

export interface SchemaValidity {
	/** False only when a schema IS stored but fails the OutputSchema check.
	 *  A scenario with no schema is not an error. */
	expectedOutputSchemaValid: boolean;
	expectedOutputSchemaErrors: { path: string; message: string }[];
}

/**
 * Return the stored schema as-is, alongside an explicit verdict on it.
 *
 * These reads used to substitute `null` for a schema that failed
 * `Value.Check(OutputSchema, ...)`. That made an invalid schema
 * indistinguishable from an unset one: a PUT would succeed with a 200 and echo
 * the schema back, then every subsequent read returned null, and the UI showed
 * an empty scenario with nothing anywhere explaining why. The data was in
 * Postgres the whole time.
 *
 * Swallowing it also made the failure permanent-looking - there was no way to
 * see what was rejected, so the natural conclusion was data loss rather than a
 * validation mismatch.
 *
 * Callers that need a *usable* schema should branch on
 * `expectedOutputSchemaValid` rather than on the value being non-null.
 */
function withSchemaValidity<T extends { expectedOutputSchema: unknown }>(
	scenario: T,
): T & SchemaValidity {
	const schema = scenario.expectedOutputSchema ?? null;

	// No schema configured is a legitimate state, not a validation failure.
	if (schema === null) {
		return {
			...scenario,
			expectedOutputSchema: null,
			expectedOutputSchemaValid: true,
			expectedOutputSchemaErrors: [],
		} as T & SchemaValidity;
	}

	if (Value.Check(OutputSchema, schema)) {
		return {
			...scenario,
			expectedOutputSchemaValid: true,
			expectedOutputSchemaErrors: [],
		} as T & SchemaValidity;
	}

	// Prefer the node-level explanation: Value.Errors can only report
	// "Expected union value" at the root for a recursive union, which does not
	// tell anyone which field is actually wrong.
	const explained = explainOutputSchemaProblems(schema);
	const errors = (
		explained.length > 0
			? explained
			: [...Value.Errors(OutputSchema, schema)].map((error) => ({
					path: error.path,
					message: error.message,
				}))
	).slice(0, MAX_SCHEMA_ERRORS);

	return {
		...scenario,
		expectedOutputSchemaValid: false,
		expectedOutputSchemaErrors: errors,
	} as T & SchemaValidity;
}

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
		return {
			data: scenarios.map(withSchemaValidity),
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

		return {
			item: withSchemaValidity(scenario),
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

		return {
			item: withSchemaValidity(scenario),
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
