import { t } from "elysia";

export const CreateKeyBody = t.Object({
	name: t.String(),
	providerId: t.Number(),
	apiKey: t.String(),
});
export type CreateKeyBody = typeof CreateKeyBody.static;
