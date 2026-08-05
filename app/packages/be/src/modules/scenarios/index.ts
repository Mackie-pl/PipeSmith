import { Elysia } from "elysia";
import { ScenarioService } from "./service";
import { EvaluationScenarioModel } from "./model";
import { deriveOutputSchema } from "./output-schema-generator";
import { ScenarioInputUpdate } from "@prismabox/Scenario";

export const evaluationScenarios = new Elysia({
	prefix: "/scenarios",
})
	.get("/", async ({ query }) => {
		const includeCount = query["includeCount"] === "true";
		return await ScenarioService.getScenarios(includeCount);
	})
	.get("/with-examples", async () => {
		return await ScenarioService.getScenariosWithExamples();
	})
	.get("/with-example-count", async () => {
		return await ScenarioService.getScenariosWithExampleCount();
	})
	.get(
		"/item/:id",
		async ({ params }) => {
			const id = parseInt(params.id);

			if (isNaN(id)) {
				throw new Error("Invalid scenario ID");
			}

			return await ScenarioService.getScenario(id);
		},
		{
			response: {
				404: EvaluationScenarioModel.notFoundError,
			},
		},
	)
	.get("item-with-examples/:id", async ({ params }) => {
		const id = parseInt(params.id);

		if (isNaN(id)) {
			throw new Error("Invalid scenario ID");
		}

		return await ScenarioService.getScenarioWithExamples(id);
	})
	.post(
		"/",
		async ({ body }) => {
			return await ScenarioService.createScenario(body);
		},
		{
			body: EvaluationScenarioModel.createBody,
			response: {
				400: EvaluationScenarioModel.validationError,
				409: EvaluationScenarioModel.validationError,
			},
		},
	)
	.post(
		"/derive-output-schema",
		async ({ body }) => {
			return await deriveOutputSchema(body);
		},
		{
			body: EvaluationScenarioModel.deriveOutputSchemaBody,
		},
	)
	.put(
		"/item/:id",
		async ({ params, body }) => {
			const id = parseInt(params.id);

			if (isNaN(id)) {
				throw new Error("Invalid scenario ID");
			}

			return await ScenarioService.updateScenario(id, body);
		},
		{
			body: ScenarioInputUpdate,
			response: {
				400: EvaluationScenarioModel.validationError,
				404: EvaluationScenarioModel.notFoundError,
				409: EvaluationScenarioModel.validationError,
			},
		},
	)
	.delete(
		"/item/:id",
		async ({ params }) => {
			const id = parseInt(params.id);

			if (isNaN(id)) {
				throw new Error("Invalid scenario ID");
			}

			return await ScenarioService.deleteScenario(id);
		},
		{
			response: {
				200: EvaluationScenarioModel.successResponse,
				404: EvaluationScenarioModel.notFoundError,
			},
		},
	);
// .patch(
//   "/item/:id/mark-used",
//   async ({ params }) => {
//     const id = parseInt(params.id);

//     if (isNaN(id)) {
//       throw new Error("Invalid scenario ID");
//     }

//     return await ScenarioService.markScenarioAsUsed(id);
//   },
//   {
//     response: {
//       200: EvaluationScenarioModel.scenarioResponse,
//       404: EvaluationScenarioModel.notFoundError,
//     },
//   }
// );
export type EvaluationScenarios = typeof evaluationScenarios;
