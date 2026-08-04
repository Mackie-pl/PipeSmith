import { InputOutputType } from "@prisma/index";
import { executeLLMRequestForExampleGen } from "../experiments/execution/handlers/llm/executor";
import { ProvidersService } from "../inference/providers/service";
import { ScenarioService } from "../scenarios/service";
import * as ExamplesModel from "./model";
import { t } from "elysia";
import { TAny } from "@sinclair/typebox";
import { ExampleGenSchema } from "../experiments/execution/handlers/llm/types";
import { asOutputSchema } from "@be/types/output-schema-sanitize";

export const generateExamples = async (
	data: ExamplesModel.generateExamplesBody,
) => {
	const { scenarioId, count, prompt, variantId, modelName } = data;
	const scenario = (await ScenarioService.getScenario(scenarioId)).item;
	const provider = await ProvidersService.getByVariantId(data.variantId);
	if (!provider) {
		throw new Error("Provider not found for the given variant ID");
	}

	const variant = provider.models.find((m) => m.id === variantId);
	if (!variant) {
		throw new Error("Model variant not found for the given variant ID");
	}
	const costProfile = variant.costProfile;
	if (!costProfile) {
		throw new Error("Cost profile not found for the given model variant");
	}

	// `getScenario` returns the stored schema as-is now (it used to substitute
	// null for anything unparseable, which hid invalid schemas entirely), so the
	// check belongs here - this function needs a *usable* schema, not merely a
	// present one. A schema stored as plain JSON Schema is usable too, and is
	// converted rather than treated as no schema at all.
	const example_expected_output_schema = asOutputSchema(
		scenario.expectedOutputSchema,
	);

	let gen_expected_output_schema: unknown = t.String();
	if (
		scenario.expectedOutputType === InputOutputType.ENUM &&
		example_expected_output_schema &&
		example_expected_output_schema.type === "object" &&
		example_expected_output_schema.properties &&
		"enum" in example_expected_output_schema.properties
	) {
		gen_expected_output_schema =
			example_expected_output_schema.properties.enum;
		// postTransform = (data: unknown) => {
		// 	return `{"enum": ${data as string}}`;
		// };
	}

	const outputSchema = t.Object({
		test_cases: t.Array(
			t.Object({
				input: t.Any(), // TODO: Add input schema
				expected_output: gen_expected_output_schema as TAny,
			}),
			{ maxItems: count, minItems: count },
		),
	});

	const result = await executeLLMRequestForExampleGen({
		provider,
		costProfile,
		modelName,
		systemPrompt: "",
		userPrompt: prompt,
		temperature: 0.7,
		maxTokens: 9999,
		outputSchema: outputSchema,
		outputSchemaType: InputOutputType.JSON,
		context: { cancellationToken: new AbortController() },
	});

	const LLMResponse = result.data;
	if (
		typeof LLMResponse === "object" &&
		LLMResponse !== null &&
		"test_cases" in LLMResponse
	) {
		return LLMResponse as ExampleGenSchema;
	}
	if (!(typeof LLMResponse === "string"))
		throw new Error("Invalid response from LLM");
	let LLMResponseStr = LLMResponse;
	if (LLMResponseStr.trim().length === 0)
		throw new Error("Empty response from LLM");
	if (LLMResponseStr.startsWith("```json")) {
		const firstBacktick = LLMResponseStr.indexOf("```");
		const secondBacktick = LLMResponseStr.indexOf("```", firstBacktick + 3);
		LLMResponseStr = LLMResponseStr.substring(
			firstBacktick + 7,
			secondBacktick,
		).trim();
		console.log("Extracted JSON string:", LLMResponseStr);
	}
	return JSON.parse(LLMResponseStr) as ExampleGenSchema;
};
