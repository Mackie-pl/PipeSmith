import { Elysia, t } from "elysia";
import * as KeysService from "./service";
import { CreateKeyBody } from "./model";

export const key = new Elysia({
	prefix: "/keys",
})
	// .get("/:providerId", async ({ params }) => {
	// 	return await KeysService.listKeys(parseInt(params.providerId));
	// })
	.post(
		"/",
		async ({ body }) => {
			return await KeysService.createKey(body);
		},
		{
			body: CreateKeyBody,
		},
	)
	.delete(
		"/:keyId",
		async ({ params }) => {
			const response = await KeysService.deleteKey(params.keyId);
			return response;
		},
		{
			params: t.Object({ keyId: t.Numeric() }),
		},
	);
export type Key = typeof key;
