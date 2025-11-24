import { t } from "elysia";
import { CostProfileInputCreate } from "@prismabox/CostProfile";

export const pinModelBody = t.Object({
	modelNameId: t.String(),
	maxModelLen: t.Number(),
	inputModalities: t.Optional(t.Array(t.String())),
	outputModalities: t.Optional(t.Array(t.String())),
	supportedParameters: t.Optional(t.Array(t.String())),
	costProfile: t.Optional(
		t.Omit(CostProfileInputCreate, ["modelVariantId", "modelVariant"]),
	),
	isFree: t.Optional(t.Boolean()),
});
// Define it as TypeScript type
export type pinModelBody = typeof pinModelBody.static;

// Cost per input token
// "completion": string,       // Cost per output token
// "request": string,          // Fixed cost per API request
// "image": string,           // Cost per image input
// "web_search": string,      // Cost per web search operation
// "internal_reasoning": string, // Cost for internal reasoning tokens
// "input_cache_read": string,   // Cost per cached input token read
// "input_cache_write": string   // Cost per cached input token write

export const ModelVariantRawApiResponse = t.Object({
	id: t.String(),
	architecture: t.Optional(
		t.Object({
			input_modalities: t.Optional(t.Array(t.String())),
			output_modalities: t.Optional(t.Array(t.String())),
		}),
	),
	supported_parameters: t.Optional(t.Array(t.String())),
	max_model_len: t.Optional(t.Number()),
	context_length: t.Optional(t.Number()),
	pricing: t.Optional(
		t.Object({
			prompt: t.Optional(
				t.String({ description: "Cost per input token" }),
			),
			completion: t.Optional(
				t.String({ description: "Cost per output token" }),
			),
			request: t.Optional(
				t.String({ description: "Fixed cost per API request" }),
			),
			image: t.Optional(
				t.String({ description: "Cost per image input" }),
			),
			audio: t.Optional(
				t.String({ description: "Cost per audio input" }),
			),
			web_search: t.Optional(
				t.String({ description: "Cost per web search operation" }),
			),
			internal_reasoning: t.Optional(
				t.String({ description: "Cost for internal reasoning tokens" }),
			),
			input_cache_read: t.Optional(
				t.String({ description: "Cost per cached input token read" }),
			),
			input_cache_write: t.Optional(
				t.String({ description: "Cost per cached input token write" }),
			),
		}),
	),
});
// Define it as TypeScript type
export type ModelVariantRawApiResponse =
	typeof ModelVariantRawApiResponse.static;
