import { Value } from "@sinclair/typebox/value";
import { prisma } from "@be/db/db";
import { MyError } from "@be/error-handling";
import { parseJSONResponse } from "@be/helpers";
import { OutputSchema } from "@be/types/output-schema";
import { sanitizeToOutputSchema } from "@be/types/output-schema-sanitize";
import { InputOutputType } from "@prisma/index";
import { executeLLMRequest } from "../experiments/execution/handlers/llm/executor";
import { ProvidersService } from "../inference/providers/service";
import { ScenarioService } from "./service";
import { EvaluationScenarioModel } from "./model";

/** Longest sample we are willing to put in the prompt, per sample. */
const MAX_SAMPLE_CHARS = 8000;

const SYSTEM_PROMPT = `### ROLE
You are a schema designer. You infer a strict output schema from sample data.

### TARGET SCHEMA DIALECT (NON-STANDARD - FOLLOW EXACTLY)
Allowed "type" values: "string", "number", "integer", "boolean", "object", "array".
Per type, these are the ONLY additional keys allowed:
- object: "properties" (map of name -> schema), "required" (array of strings), "additionalProperties" (boolean)
- array: "items" (a schema), "minItems", "maxItems", "uniqueItems"
- string: "maxLength", "minLength", "pattern", "format" (one of "date", "time", "date-time", "email", "uri", "uuid")
- number / integer: "min", "max"   <- NOT "minimum" / "maximum"
- boolean: none
Any node may also have "description", "enum" (an array of string, number, boolean or null)
and "nullable" (boolean).
"nullable": true means the value may be null. It is NOT the same as being optional:
leave a field out of "required" when it may be absent, and mark it "nullable" when it is
always present but may hold null. A field can be both.
Never write "type": ["string", "null"] - use "type": "string" with "nullable": true.

FORBIDDEN keys anywhere: $schema, $ref, $defs, definitions, oneOf, anyOf, allOf, not,
if, then, else, title, patternProperties, const, default, examples.
Recursion via $ref is impossible in this dialect - inline every nested schema.
The ROOT node MUST be {"type": "object", ...}.

### EXAMPLE OF A VALID SCHEMA
{"type":"object","properties":{"sentiment":{"type":"string","enum":["positive","neutral","negative"],"description":"Overall sentiment"},"score":{"type":"number","min":0,"max":1},"reason":{"type":"string","nullable":true,"description":"Why, or null when there is nothing to say"},"tags":{"type":"array","items":{"type":"string"}}},"required":["sentiment","score","reason"]}

### RESPONSE FORMAT
Return ONLY the JSON schema object. No prose, no explanation, no markdown fences.`;

const formatErrors = (candidate: unknown, limit: number) =>
	[...Value.Errors(OutputSchema, candidate)]
		.slice(0, limit)
		.map((e) => `${e.path || "/"}: ${e.message}`);

const truncate = (value: string) =>
	value.length > MAX_SAMPLE_CHARS
		? `${value.slice(0, MAX_SAMPLE_CHARS)}... [truncated]`
		: value;

export const deriveOutputSchema = async (
	data: EvaluationScenarioModel.deriveOutputSchemaBody,
) => {
	const {
		scenarioId,
		variantId,
		modelName,
		rawSample,
		typeboxSource,
		exampleIds,
		instructions,
	} = data;

	const scenario = (await ScenarioService.getScenario(scenarioId)).item;

	const provider = await ProvidersService.getByVariantId(variantId);
	if (!provider) {
		throw new MyError("Provider not found for the given variant ID");
	}
	const variant = provider.models.find((m) => m.id === variantId);
	if (!variant) {
		throw new MyError("Model variant not found for the given variant ID");
	}
	// Deliberately NOT requiring a cost profile: models pinned from local/vLLM
	// providers never have one, and getRunCost() already treats it as optional.

	// ---- Gather samples -----------------------------------------------------
	const examples = exampleIds?.length
		? await prisma.example.findMany({
				where: { id: { in: exampleIds }, scenarioId },
				select: { id: true, expectedOutput: true },
			})
		: [];

	const sampleBlocks = [
		...(rawSample?.trim() ? [truncate(rawSample.trim())] : []),
		...examples
			.filter((e) => e.expectedOutput !== null)
			.map((e) => `- SAMPLE: ${truncate(JSON.stringify(e.expectedOutput))}`),
	];

	const source = typeboxSource?.trim();
	if (!sampleBlocks.length && !source) {
		throw new MyError(
			"No sample data provided. Paste a sample, pick examples that have an expected output, or paste a TypeBox definition.",
		);
	}

	// ---- Build the prompt ---------------------------------------------------
	// A TypeBox definition is a translation job, not an inference job: the shape is
	// already stated, we only reach the model because the snippet references
	// constants and helpers that live elsewhere in the user's codebase.
	const task = source
		? [
				"### TYPEBOX DEFINITION",
				truncate(source),
				"",
				"### TASK",
				"Translate the TypeBox definition above into the target dialect.",
				"Some referenced constants, sub-schemas and helper functions are NOT included.",
				"Infer their intent from their names and how they are used:",
				'- a helper like orNull(X) / nullable(X) means the value may be null - emit X with "nullable": true',
				'- a helper like orEmpty("note") means a string, using the argument as its description',
				"- an UPPER_CASE constant spread into string options usually carries format or",
				"  pattern hints (ISO dates, HH:MM times) - capture that in the description",
				"- a PascalCase constant used as a value is a nested schema - infer a reasonable",
				"  object or array shape from its name",
				"Keep every property name exactly as written, and preserve which ones are required.",
				"Return ONLY the JSON schema object.",
			]
		: [
				"### SAMPLE DATA",
				sampleBlocks.join("\n"),
				"",
				"### TASK",
				"Infer the output schema that describes the sample data above.",
				"Return ONLY the JSON schema object.",
			];

	const basePrompt = [
		"### SCENARIO CONTEXT",
		scenario.name,
		scenario.description ?? "(no description provided)",
		"",
		...task,
		...(instructions?.trim()
			? ["", "### ADDITIONAL INSTRUCTIONS", instructions.trim()]
			: []),
	].join("\n");

	const run = async (userPrompt: string) => {
		const result = await executeLLMRequest({
			provider,
			costProfile: variant.costProfile ?? undefined,
			modelName,
			systemPrompt: SYSTEM_PROMPT,
			userPrompt,
			temperature: 0.1,
			maxTokens: Math.min(4000, variant.maxModelLen || 4000),
			// Intentionally no outputSchema: our dialect's meta-schema cannot pass the
			// Value.Check(OutputSchema, ...) gate in executeLLMRequest (it would need
			// $ref for recursion and a schema-valued additionalProperties), so asking
			// for structured output here would silently degrade to free text anyway.
			// We own the parse/validate loop below instead.
			outputSchema: undefined,
			outputSchemaType: InputOutputType.JSON,
			context: { cancellationToken: new AbortController() },
		});
		// executeLLMRequest returns { success: false, error } instead of throwing -
		// surface the real message rather than a generic "invalid response".
		if (!result.success) {
			throw new MyError(
				`LLM request failed: ${result.error ?? "unknown error"}`,
			);
		}
		const raw = typeof result.data === "string" ? result.data : "";
		if (!raw.trim()) throw new MyError("Empty response from LLM");
		return raw;
	};

	const coerce = (raw: string) => {
		let parsed: unknown;
		try {
			parsed = parseJSONResponse(raw);
		} catch {
			return null;
		}
		return sanitizeToOutputSchema(parsed);
	};

	let raw = await run(basePrompt);
	let candidate = coerce(raw);
	let repaired = false;

	if (!candidate || !Value.Check(OutputSchema, candidate)) {
		repaired = true;
		const errors = candidate
			? formatErrors(candidate, 8).join("\n")
			: "The response was not parseable JSON.";
		raw = await run(
			[
				basePrompt,
				"",
				"### PREVIOUS ATTEMPT (INVALID)",
				raw,
				"",
				"### VALIDATION ERRORS",
				errors,
				"",
				"Return a corrected schema that follows the dialect exactly.",
				"Output ONLY the JSON object.",
			].join("\n"),
		);
		candidate = coerce(raw);
	}

	if (!candidate || !Value.Check(OutputSchema, candidate)) {
		const detail = candidate
			? formatErrors(candidate, 3).join("; ")
			: "the response was not parseable JSON";
		throw new MyError(
			`The model did not return a valid output schema (${detail}). Try a different model or a clearer sample.`,
		);
	}

	if (candidate["type"] !== "object") {
		throw new MyError(
			`The derived schema must have an object at its root, got "${candidate["type"]}".`,
		);
	}

	return {
		schema: candidate as OutputSchema,
		raw,
		repaired,
	};
};
