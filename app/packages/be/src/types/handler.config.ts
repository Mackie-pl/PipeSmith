import { t } from "elysia";

export const LLMHandlerConfig = t.Object({
	systemPrompt: t.Optional(t.String()),
	promptTemplate: t.Optional(t.String()),
	temperature: t.Optional(t.Number({ minimum: 0, maximum: 2, default: 0.7 })),
	maxTokens: t.Optional(t.Number({ minimum: 1, default: 1000 })),
	stop: t.Optional(t.Array(t.String())),
	schemaType: t.Optional(
		t.Union([
			t.Literal("node-output-schema"),
			t.Literal("separate-json-schema"),
			t.Literal("json-object"),
		]),
	),
	attachFiles: t.Optional(
		t.Union(
			[
				t.Literal("auto"),
				t.Literal("none"),
				t.Literal("images"),
				t.Literal("documents"),
			],
			{
				default: "auto",
				description:
					"Which example files to send to the model as multimodal input. 'auto' sends every supported image/PDF the model can accept.",
			},
		),
	),
	imageDetail: t.Optional(
		t.Union([t.Literal("auto"), t.Literal("low"), t.Literal("high")], {
			description:
				"Image resolution hint passed to the provider for attached images.",
		}),
	),
	_usedModelName: t.Optional(
		t.String({
			description:
				"When used model is removed, this field is used to inform user",
		}),
	),
	_usedModelProviderName: t.Optional(
		t.String({
			description:
				"When used model/variant is removed, this field is used to inform user",
		}),
	),
});

export type LLMHandlerConfig = typeof LLMHandlerConfig.static;

// other handler configs to be added later

export const HandlerConfig = t.Union([LLMHandlerConfig]);

export type HandlerConfig = typeof HandlerConfig.static;
