import { HandlerType } from "@prisma/index";
import { BaseHandler } from "../base";
import {
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	SerializableChatCompletionParams,
	ValidateResult,
} from "../../types/types";
import type {
	ChatCompletion,
	ChatCompletionAssistantMessageParam,
	ChatCompletionCreateParams,
	ChatCompletionSystemMessageParam,
	ChatCompletionUserMessageParam,
	CompletionUsage,
} from "openai/resources/index";
import { ValidateError, ValidationErrorCode } from "../../types/error.types";
import { ValidationErrorFactory } from "../../helpers/error-factory/validation-error.factory";
import { Value } from "@sinclair/typebox/value";
import { LLMHandlerConfig } from "@be/types/handler.config";
import { getDecryptedKey } from "@be/modules/inference/keys/service";
import { clearBaseUrl } from "@be/helpers";
import { getRunCost } from "@be/modules/experiments/cost-calculator";

/**
 * LLM handler - Processes text using Large Language Models
 * Supports OpenAI-compatible APIs and structured outputs
 */
export class LLMHandler extends BaseHandler {
	readonly handlerType = HandlerType.LLM;

	async execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult> {
		const startTime = Date.now();

		try {
			this.checkCancellation(context);

			// Validate model configuration
			if (!input.model?.variant) {
				return this.createGeneralErrorResult(
					"LLM handler requires a model variant configuration",
					Date.now() - startTime,
				);
			}

			const config = Value.Check(
				LLMHandlerConfig,
				input.step.handlerConfig,
			)
				? input.step.handlerConfig
				: {};
			const {
				systemPrompt = "",
				promptTemplate = "{{text}}",
				temperature = 0.7,
				maxTokens = 1000,
				// structuredOutput = false,
				// outputSchema,
				stop,
			} = config;

			// Validate configuration
			const configValidation = this.validateConfig(config);
			if (!configValidation.valid) {
				return this.createGeneralErrorResult(
					`Configuration validation failed: ${configValidation.errors?.join(", ")}`,
					Date.now() - startTime,
				);
			}

			// Prepare input data
			const processedInput = this.mergeDependencyOutputs(
				input.dependencies,
			);
			const inputData = processedInput || input.example.inputData;

			// Render prompt template
			const prompt = this.renderPromptTemplate(promptTemplate, {
				input: inputData,
				example: input.example,
				dependencies: input.dependencies,
			});

			// Validate input against schema if provided
			if (input.step.inputSchema) {
				const inputValidation = this.validateInput(
					inputData,
					input.step.inputSchema,
				);
				if (!inputValidation.valid) {
					return this.createValidationErrorResult(
						`Input validation failed: ${inputValidation.errors?.join(", ")}`,
						false,
						Date.now() - startTime,
					);
				}
			}

			// Execute LLM request
			const llmResult = await this.executeLLMRequest({
				provider: input.model.variant.provider,
				costProfile: input.model.costProfile,
				modelName: input.model.name,
				systemPrompt,
				userPrompt: prompt,
				temperature,
				maxTokens,
				// structuredOutput,
				// outputSchema,
				context,
				stop,
			});

			if (!llmResult.success) {
				return this.createGeneralErrorResult(
					llmResult.error ?? "LLM request failed",
					Date.now() - startTime,
				);
			}

			// Validate output against schema
			const outputValidation = this.validateOutput(
				llmResult.data,
				input.step.outputSchema,
			);
			if (!outputValidation.valid) {
				return this.createValidationErrorResult(
					outputValidation.errors || [],
					true,
					Date.now() - startTime,
				);
			}

			return this.createSuccessOutput(
				llmResult.data,
				{
					duration: Date.now() - startTime,
					tokens: llmResult.tokens,
					costNano: llmResult.costNano,
					custom: {
						modelUsed: input.model.name,
						providerId: input.model.variant.provider.id,
						temperature,
						maxTokens,
					},
				},
				undefined,
				[
					`LLM request completed using ${input.model.name}`,
					`Tokens: ${llmResult.tokens?.total ?? 0} (${llmResult.tokens?.prompt ?? 0} prompt + ${llmResult.tokens?.completion ?? 0} completion)`,
					`Cost: $${Number((llmResult.costNano ?? 0n) / 1000000000n).toFixed(6)}`,
				],
				{
					llmRequest: llmResult.llmRequest,
				},
				outputValidation.valid,
				outputValidation.errors,
			);
		} catch (error) {
			const errorMessage =
				error instanceof Error
					? error.message
					: "Unknown error in LLM handler";
			return this.createGeneralErrorResult(
				errorMessage,
				Date.now() - startTime,
			);
		}
	}

	override validateConfig(config: any): ValidateResult {
		const errors: ValidateError[] = [];

		if (config.temperature !== undefined) {
			if (
				typeof config.temperature !== "number" ||
				config.temperature < 0 ||
				config.temperature > 2
			) {
				errors.push(
					ValidationErrorFactory.createError({
						code: ValidationErrorCode.INVALID_TEMPERATURE,
						message: "temperature must be a number between 0 and 2",
					}),
				);
			}
		}

		if (config.maxTokens !== undefined) {
			if (typeof config.maxTokens !== "number" || config.maxTokens < 1) {
				errors.push(
					ValidationErrorFactory.createError({
						code: ValidationErrorCode.INVALID_MAX_TOKENS,
						message: "maxTokens must be a positive number",
					}),
				);
			}
		}

		if (
			config.promptTemplate !== undefined &&
			typeof config.promptTemplate !== "string"
		) {
			errors.push(
				ValidationErrorFactory.createError({
					code: ValidationErrorCode.INVALID_PROMPT_TEMPLATE,
					message: "promptTemplate must be a string",
				}),
			);
		}

		if (
			config.structuredOutput !== undefined &&
			typeof config.structuredOutput !== "boolean"
		) {
			errors.push(
				ValidationErrorFactory.createError({
					code: ValidationErrorCode.INVALID_STRUCTURED_OUTPUT,
					message: "structuredOutput must be a boolean",
				}),
			);
		}

		return {
			valid: errors.length === 0,
			errors: errors.length > 0 ? errors : undefined,
		};
	}

	override getDefaultConfig(): any {
		return {
			systemPrompt: "You are a helpful AI assistant.",
			promptTemplate: "{{text}}",
			temperature: 0.7,
			maxTokens: 1000,
			structuredOutput: false,
		};
	}

	/**
	 * Render prompt template with variables
	 */
	private renderPromptTemplate(
		template: string,
		variables: Record<string, any>,
	): string {
		let rendered = template;

		let inputText = null;
		if (typeof variables["input"]["inputData"]?.text === "string") {
			inputText = variables["input"]["inputData"].text;
		}

		//if no {{..}} template is found, append it at the end anyway
		if (!rendered.match(/{{.*}}/)) {
			rendered += "\n\n" + inputText;
		}

		rendered = rendered.replace(new RegExp("{{text}}", "g"), inputText);

		const outVars = {
			...variables,
			...variables["input"],
			...variables["input"]["inputData"],
		};

		// Simple template rendering - replace {{variable}} with values
		for (const [key, value] of Object.entries(outVars)) {
			const placeholder = `{{${key}}}`;
			const replacement =
				typeof value === "string" ? value : JSON.stringify(value);
			rendered = rendered.replace(
				new RegExp(placeholder, "g"),
				replacement,
			);
		}

		return rendered;
	}

	// Analyse sentiment of given comment and output simply "positive","negative" or "neutral". Finish after outputting this single word.

	// Comment:
	// {{text}}

	// 	Classify the sentiment of the following Polish product review as positive, negative, or neutral.
	// Return exactly one of these three words, in lowercase, with no punctuation or explanations.
	// Even very short or slang comments must be classified.

	// Comment:
	// '''{{text}}'''
	/**
	 * Execute LLM request via provider API
	 */
	private async executeLLMRequest(params: {
		provider: NonNullable<HandlerInput["model"]>["variant"]["provider"];
		costProfile: NonNullable<HandlerInput["model"]>["costProfile"];
		modelName: string;
		systemPrompt: string;
		userPrompt: string;
		temperature: number;
		maxTokens: number;
		structuredOutput?: boolean;
		outputSchema?: any;
		context: ExecutionContext;
		stop?: string[];
	}): Promise<{
		success: boolean;
		data?: any;
		tokens?: { prompt: number; completion: number; total: number };
		costNano?: bigint;
		error?: string;
		llmRequest?: SerializableChatCompletionParams;
	}> {
		const {
			provider,
			costProfile,
			modelName,
			systemPrompt,
			userPrompt,
			temperature,
			maxTokens,
			structuredOutput,
			outputSchema,
			context,
		} = params;

		try {
			// Check for cancellation before making request
			this.checkCancellation(context);

			if (!provider.isOpenAICompatible) {
				throw new Error(
					`Provider ${provider.name} is not OpenAI compatible`,
				);
			}

			// Prepare request body
			const messages: (
				| ChatCompletionSystemMessageParam
				| ChatCompletionUserMessageParam
				| ChatCompletionAssistantMessageParam
			)[] = [
				...(systemPrompt
					? [{ role: "system" as const, content: systemPrompt }]
					: []),
				{ role: "user" as const, content: userPrompt },
			];

			const requestBody: SerializableChatCompletionParams = {
				model: modelName,
				messages,
				temperature,
				max_tokens: maxTokens,
				stop: params.stop,
			};
			// console.log("Request body: ", requestBody);

			// Add structured output if requested
			// if (structuredOutput && outputSchema) {
			// 	requestBody.response_format = {
			// 		type: "json_object",
			// 		schema: outputSchema,
			// 	};
			// }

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

			const baseUrl = clearBaseUrl(provider.baseUrl);

			// Make API request
			const response = await fetch(`${baseUrl}/v1/chat/completions`, {
				method: "POST",
				headers,
				body: JSON.stringify(requestBody),
				signal: context.cancellationToken.signal,
			});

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
			let data = content;
			if (structuredOutput) {
				try {
					data = JSON.parse(content);
				} catch (parseError) {
					throw new Error(
						`Failed to parse structured output: ${parseError}`,
					);
				}
			}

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
				llmRequest: requestBody,
			};
		} catch (error) {
			return {
				success: false,
				error:
					error instanceof Error
						? error.message
						: "Unknown LLM error",
			};
		}
	}
}
