import { Elysia, t } from "elysia";
import * as ExamplesService from "./service";
import * as ExamplesModel from "./model";
import { MyError } from "../../error-handling";
import { generateExamples } from "./examples-generator";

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
	.get(
		"/items/random",
		async ({ query }) => {
			const response = await ExamplesService.getRandomItems(
				query.scenarioId,
				query.count,
			);
			return response;
		},
		{
			query: t.Object({
				scenarioId: t.Optional(t.Number()),
				count: t.Number(),
			}),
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
		"/items",
		async ({ body }) => {
			const response = await ExamplesService.addItems(body);
			return response;
		},
		{
			body: t.Array(ExamplesModel.addItemBody),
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
	.post(
		"/item/:id/files",
		async ({ body, params }) => {
			const files = Array.isArray(body.files) ? body.files : [body.files];
			const response = await ExamplesService.addFilesToItem(
				parseInt(params.id),
				files,
			);
			return response;
		},
		{
			body: ExamplesModel.uploadItemFilesBody,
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
	.post(
		"/generate",
		async ({ body }) => {
			const response = await generateExamples(body);
			return response;
		},
		{
			body: ExamplesModel.generateExamplesBody,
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
