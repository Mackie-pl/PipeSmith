import { Elysia } from "elysia";
import * as ExamplesService from "./service";
import * as ExamplesModel from "./model";
import { MyError } from "../../error-handling";

export const evaluationExamples = new Elysia({
	prefix: "/examples",
})
	.get(
		"/items",
		async ({ query }) => {
			const response = await ExamplesService.getItems(
				query.scenarioId,
				query.page,
				query.pageSize,
			);
			return response;
		},
		{
			query: ExamplesModel.getItemsByScenarioIdBody,
			// response: {
			// 	200: AuthModel.signInResponse,
			// 	400: AuthModel.signInInvalid
			// }
		},
	)
	.get("/item/:id", async ({ params }) => {
		const response = await ExamplesService.getItem(parseInt(params.id));
		return response;
	})
	.post(
		"/item",
		async ({ body }) => {
			const response = await ExamplesService.addItem(body);
			return response;
		},
		{
			body: ExamplesModel.addItemBody,
			// response: {
			//   200: ExamplesModel.addItemResponse,
			// },
		},
	)
	.post(
		"import",
		async ({ body }) => {
			const file = body.file;
			if (file?.type !== "text/csv") {
				throw new MyError("File type not supported", 422);
			}
			const response = await ExamplesService.importExamples(body);
			return response;
		},
		{
			body: ExamplesModel.importExamplesBody,
		},
	)
	.put(
		"/item/:id",
		async ({ body, params }) => {
			const response = await ExamplesService.updateItem(
				parseInt(params.id),
				body,
			);
			return response;
		},
		{
			body: ExamplesModel.updateItemBody,
		},
	)
	.delete("/item/:id", async ({ params }) => {
		const response = await ExamplesService.deleteItem(parseInt(params.id));
		return response;
	})
	.delete(
		"/items/:scenarioId",
		async ({ params }) => {
			const response = await ExamplesService.deleteAllItems(
				parseInt(params.scenarioId),
			);
			return response;
		},
		{
			query: ExamplesModel.getItemsByScenarioIdBody,
		},
	);
export type EvaluationExamples = typeof evaluationExamples;
