import { OutputSchema, toJsonSchema } from "@be/types/output-schema";
import {
	ExecutionContext,
	HandlerInput,
	SerializableChatCompletionParams,
} from "../../types/types";
import { InputOutputType } from "@prisma/index";
import {
	ChatCompletion,
	ChatCompletionAssistantMessageParam,
	ChatCompletionSystemMessageParam,
	ChatCompletionUserMessageParam,
	CompletionUsage,
} from "openai/resources/index";
import { getDecryptedKey } from "@be/modules/inference/keys/service";
import { buildProviderApiUrl, parseJSONResponse } from "@be/helpers";
import { getRunCost } from "@be/modules/experiments/cost-calculator";
import { ExampleGenSchema } from "./types";
import { Value } from "@sinclair/typebox/value";
import {
	buildAttachmentContentParts,
	redactAttachmentData,
	type LLMAttachment,
	type SkippedAttachment,
} from "./attachments";
import type { LLMHandlerConfig } from "@be/types/handler.config";

export const executeLLMRequestForEval = async (params: {
	provider: NonNullable<HandlerInput["model"]>["variant"]["provider"];
	costProfile: NonNullable<HandlerInput["model"]>["costProfile"];
	modelName: string;
	systemPrompt: string;
	userPrompt: string;
	temperature: number;
	maxTokens: number;
	structuredOutput?: "json_object" | "json_schema";
	outputSchema?: OutputSchema;
	outputSchemaType?: InputOutputType;
	context: Pick<ExecutionContext, "cancellationToken">;
	stop?: string[];
}) => executeLLMRequest(params);

export const executeLLMRequestForExampleGen = async (params: {
	provider: NonNullable<HandlerInput["model"]>["variant"]["provider"];
	costProfile: NonNullable<HandlerInput["model"]>["costProfile"];
	modelName: string;
	systemPrompt: string;
	userPrompt: string;
	temperature: number;
	maxTokens: number;
	structuredOutput?: "json_object" | "json_schema";
	outputSchema?: typeof ExampleGenSchema;
	outputSchemaType?: InputOutputType;
	context: Pick<ExecutionContext, "cancellationToken">;
	stop?: string[];
}) => executeLLMRequest(params);

/**
 * Execute LLM request via provider API
 */
export const executeLLMRequest = async (params: {
	provider: NonNullable<HandlerInput["model"]>["variant"]["provider"];
	costProfile: NonNullable<HandlerInput["model"]>["costProfile"];
	modelName: string;
	systemPrompt: string;
	userPrompt: string;
	temperature: number;
	maxTokens: number;
	structuredOutput?: "json_object" | "json_schema";
	outputSchema?: unknown;
	outputSchemaType?: InputOutputType;
	context: Pick<ExecutionContext, "cancellationToken">;
	stop?: string[];
	attachments?: LLMAttachment[];
	imageDetail?: LLMHandlerConfig["imageDetail"];
}): Promise<{
	success: boolean;
	data?: unknown;
	tokens?: { prompt: number; completion: number; total: number };
	costNano?: bigint;
	error?: string;
	llmRequest?: SerializableChatCompletionParams;
	attachmentsSent?: number;
	skippedAttachments?: SkippedAttachment[];
}> => {
	const {
		provider,
		costProfile,
		modelName,
		systemPrompt,
		userPrompt,
		temperature,
		maxTokens,
		// structuredOutput,
		outputSchema,
		context,
		attachments,
		imageDetail,
	} = params;

	console.log("Executing LLM request", { providerId: provider.id, modelName });

	try {
		// Check for cancellation before making request

		if (!provider.isOpenAICompatible) {
			throw new Error(
				`Provider ${provider.name} is not OpenAI compatible`,
			);
		}

		// Turn images/PDFs into multimodal content parts (standard LLM path)
		const { parts: attachmentParts, skipped: skippedAttachments } =
			attachments?.length
				? await buildAttachmentContentParts(attachments, {
						imageDetail,
						signal: context.cancellationToken.signal,
					})
				: { parts: [], skipped: [] as SkippedAttachment[] };

		const userContent: ChatCompletionUserMessageParam["content"] =
			attachmentParts.length > 0
				? [
						...(userPrompt
							? [{ type: "text" as const, text: userPrompt }]
							: []),
						...attachmentParts,
					]
				: userPrompt;

		// Prepare request body
		const messages: (
			| ChatCompletionSystemMessageParam
			| ChatCompletionUserMessageParam
			| ChatCompletionAssistantMessageParam
		)[] = [
			...(systemPrompt
				? [{ role: "system" as const, content: systemPrompt }]
				: []),
			{ role: "user" as const, content: userContent },
		];

		const requestBody: SerializableChatCompletionParams = {
			model: modelName,
			messages,
			temperature,
			max_tokens: maxTokens,
			stop: params.stop,
		};

		let postTransform: undefined | ((data: unknown) => unknown) = undefined;

		// Add structured output if requested
		if (outputSchema && Value.Check(OutputSchema, outputSchema)) {
			let schema = outputSchema;
			if (
				params.outputSchemaType === "ENUM" &&
				outputSchema.type === "object" &&
				outputSchema.properties &&
				"enum" in outputSchema.properties
			) {
				schema = outputSchema.properties.enum;
				postTransform = (data: unknown) => {
					return `{"enum": ${data as string}}`;
				};
			}
			requestBody.response_format = {
				type: "json_schema",
				json_schema: {
					name: "schema",
					strict: true,
					// `nullable`/`min`/`max` are ours; providers want standard
					// JSON Schema.
					schema: toJsonSchema(schema),
				},
			};
		}
		// Never log the inlined file bytes
		console.log("Request body: ", redactAttachmentData(requestBody));

		const headers: Record<string, string> = {
			"Content-Type": "application/json",
		};
		if (provider.keys.length > 0) {
			const key = await getDecryptedKey(provider.keys[0].id);
			headers.Authorization = `Bearer ${key}`;
		}

		if (!provider.baseUrl) {
			throw new Error(`Provider ${provider.name} has no base URL`);
		}

		const url = buildProviderApiUrl(
			provider.baseUrl,
			"/chat/completions",
			provider.apiPathPrefix,
		);

		// Make API request
		const response = await fetch(url, {
			method: "POST",
			headers,
			body: JSON.stringify(requestBody),
			signal: context.cancellationToken.signal,
		});

		console.log("LLM provider responded with status", response.status);

		if (!response.ok) {
			const errorText = await response.text();
			throw new Error(
				`LLM API request failed: ${response.status} ${errorText}`,
			);
		}

		const result = (await response.json()) as ChatCompletion;

		console.log("Received response from LLM provider", result);
		// Extract response data
		const content = result.choices[0]?.message?.content;
		if (!content) {
			throw new Error("No content in LLM response");
		}

		// Parse structured output if requested
		let data: unknown = content;
		if (postTransform) data = postTransform(data);
		if (outputSchema) {
			try {
				data = parseJSONResponse(content);
			} catch (parseError: unknown) {
				throw new Error(
					`Failed to parse structured output: ${parseError}`,
				);
			}
		}

		console.log("passed..", data);

		// Extract token usage
		const usage: Partial<CompletionUsage> = result.usage ?? {};
		const tokens = {
			prompt: usage.prompt_tokens ?? 0,
			completion: usage.completion_tokens ?? 0,
			total: usage.total_tokens ?? 0,
		};

		const costNano = getRunCost(tokens, costProfile);

		return {
			success: true,
			data,
			tokens,
			costNano,
			// stored with the run step - keep the shape, drop the base64 payloads
			llmRequest: redactAttachmentData(requestBody),
			attachmentsSent: attachmentParts.length,
			skippedAttachments,
		};
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : "Unknown LLM error",
		};
	}
};
