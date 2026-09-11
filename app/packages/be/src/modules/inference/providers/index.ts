import { Elysia, t } from "elysia";
import { ensurePinnedModel } from '../../experiments/service';
import { ProviderInputCreate, ProviderInputUpdate } from "@prismabox/Provider";
import { ProvidersService } from "./service";
import * as ProviderModel from "./model";

export const provider = new Elysia({
	prefix: "/providers",
})
	.get("/", async () => {
		return await ProvidersService.getItems();
	})
	.get("/with-models-count", async () => {
		return await ProvidersService.getItemsWithModelsCount();
	})
	//ping to check if running
	.get("/item/:id/ping", async ({ params }) => {
		return await ProvidersService.ping(parseInt(params.id));
	})
	.get("/item/:id/models", async ({ params }) => {
		// get ALL models available directly from provider API
		const response = await ProvidersService.getModels(parseInt(params.id));
		return response;
	})
	.post('/item/:id/pin-model', async ({ params, body }) => {
		const variant = await ensurePinnedModel(Number(params.id), body.modelNameId);
		return { modelId: variant.modelId, modelVariantId: variant.id, providerId: Number(params.id), modelName: body.modelNameId };
	}, { body: t.Object({ modelNameId: t.String({ minLength: 1 }) }) })
	.get("/item/:id", async ({ params }) => {
		const response = await ProvidersService.getItem(parseInt(params.id));
		return response;
	})
	.post(
		"/",
		async ({ body }) => {
			return await ProvidersService.addItem(body);
		},
		{
			body: ProviderInputCreate,
		},
	)
	.put(
		"/item/:id",
		async ({ body, params }) => {
			return await ProvidersService.updateItem(parseInt(params.id), body);
		},
		{
			body: ProviderInputUpdate,
		},
	)
	.post(
		"/item/:id/models",
		async ({ params, body }) => {
			const response = await ProvidersService.addModel(
				parseInt(params.id),
				body,
			);
			return response;
		},
		{
			body: ProviderModel.pinModelBody,
		},
	)
	.post("/item/:id/models-auto-pin", async ({ params }) => {
		const response = await ProvidersService.autoPinModels(
			parseInt(params.id),
		);
		return response;
	})
	.delete("/item/:id", async ({ params }) => {
		const response = await ProvidersService.deleteItem(parseInt(params.id));
		return response;
	})
	.delete("/item/:id/models/:modelProvidedId", async ({ params }) => {
		const response = await ProvidersService.unpinModel(
			parseInt(params.id),
			parseInt(params.modelProvidedId),
		);
		return response;
	});

export type Provider = typeof provider;
