import { Elysia } from "elysia";
import { PipelinesService } from "./service";
// import { ExamplesModel } from "./model";
import { PipelineInputCreate } from "@prismabox/Pipeline";
import { PipelinesModel } from "./model";

export const pipelines = new Elysia({
	prefix: "/pipelines",
})
	.get(
		"/",
		async () => {
			const response = await PipelinesService.getItems();
			return response;
		},
		{
			// response: {
			// 	200: AuthModel.signInResponse,
			// 	400: AuthModel.signInInvalid
			// }
		},
	)
	.get("/with-versions", async () => {
		return await PipelinesService.getItemsWithVersions();
	})
	.get("/:id", async ({ params }) => {
		const response = await PipelinesService.getItem(parseInt(params.id));
		return response;
	})
	.get("/:id/versions", async ({ params }) => {
		const response = await PipelinesService.getItemVersions(
			parseInt(params.id),
		);
		return response;
	})
	.get("/:id/experiments", async ({ params }) => {
		const response = await PipelinesService.getItemExperiments(
			parseInt(params.id),
		);
		return response;
	})
	.get("/:id/last-version", async ({ params }) => {
		const response = await PipelinesService.getItemLastVersion(
			parseInt(params.id),
		);
		return response;
	})
	//get pipeline with steps
	.get("/:id/steps", async ({ params }) => {
		const response = await PipelinesService.getItemSteps(
			parseInt(params.id),
		);
		return response;
	})
	.put(
		"/:id/steps",
		async ({ params, body }) => {
			const response = await PipelinesService.updateSteps(
				parseInt(params.id),
				body,
			);
			return response;
		},
		{
			body: PipelinesModel.updateStepsBody,
		},
	)
	.post(
		"/",
		async ({ body }) => {
			const response = await PipelinesService.addItem(body);
			return response;
		},
		{
			body: PipelineInputCreate,
			// response: {
			//   200: ExamplesModel.addItemResponse,
			// },
		},
	)
	// .put(
	//   "/item/:id",
	//   async ({ body, params }) => {
	//     const response = await ExamplesService.updateItem(
	//       parseInt(params.id),
	//       body
	//     );
	//     return response;
	//   },
	//   {
	//     body: ExamplesModel.updateItemBody,
	//   }
	// )
	.delete("/:id", async ({ params }) => {
		const response = await PipelinesService.deleteItem(parseInt(params.id));
		return response;
	});
export type Pipelines = typeof pipelines;
