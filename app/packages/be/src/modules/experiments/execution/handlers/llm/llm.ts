import { HandlerType, InputOutputType } from "@prisma/index";
import { BaseHandler } from "../base";
import {
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	ValidateResult,
} from "../../types/types";
import { ValidateError, ValidationErrorCode } from "../../types/error.types";
import { ValidationErrorFactory } from "../../helpers/error-factory/validation-error.factory";
import { Value } from "@sinclair/typebox/value";
import { LLMHandlerConfig } from "@be/types/handler.config";
import { OutputSchema } from "@be/types/output-schema";
import { executeLLMRequest } from "./executor";
import { collectAttachments, selectAttachments } from "./attachments";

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
				schemaType = undefined,
				// structuredOutput = false,
				// outputSchema,
				stop,
				attachFiles = "auto",
				imageDetail,
			} = config;

			let outputSchema: OutputSchema | undefined = undefined;
			let outputSchemaType: InputOutputType | undefined = undefined;
			if (
				schemaType === "node-output-schema" &&
				input.step.outputSchema &&
				Value.Check(OutputSchema, input.step.outputSchema)
			) {
				outputSchema = input.step.outputSchema;
				outputSchemaType = input.step.outputSchemaType;
			}
			// TODO handle separate output schema, maybe?

			let structuredOutput: "json_object" | "json_schema" | undefined =
				undefined;
			if (outputSchema) {
				structuredOutput = "json_schema";
			} else if (schemaType === "json-object") {
				structuredOutput = "json_object";
			}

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

			// Images/PDFs attached to the example go to the model as
			// multimodal content on this same LLM request
			const { selected: attachments, skipped: notSelected } =
				selectAttachments(collectAttachments(input), {
					mode: attachFiles,
					inputModalities: input.model.variant.inputModalitiesSet
						? input.model.variant.inputModalities
						: null,
				});

			// Execute LLM request
			const llmResult = await executeLLMRequest({
				provider: input.model.variant.provider,
				costProfile: input.model.costProfile,
				modelName: input.model.name,
				systemPrompt,
				userPrompt: prompt,
				temperature,
				maxTokens,
				structuredOutput,
				outputSchema,
				outputSchemaType,
				context,
				stop,
				attachments,
				imageDetail,
			});

			if (!llmResult.success) {
				return this.createGeneralErrorResult(
					llmResult.error ?? "LLM request failed",
					Date.now() - startTime,
				);
			}

			let outputValidation: ValidateResult = {
				valid: true,
				errors: [],
			};
			// Validate output against schema
			if (input.step.outputSchema) {
				outputValidation = this.validateOutput(
					llmResult.data,
					input.step.outputSchema,
				);
				if (!outputValidation.valid) {
					return this.createValidationErrorResult(
						outputValidation.errors ?? [],
						true,
						Date.now() - startTime,
					);
				}
			}

			const skippedAttachments = [
				...notSelected,
				...(llmResult.skippedAttachments ?? []),
			];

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
						attachmentsSent: llmResult.attachmentsSent ?? 0,
						attachmentsSkipped: skippedAttachments.length,
					},
				},
				undefined,
				[
					`LLM request completed using ${input.model.name}`,
					`Tokens: ${llmResult.tokens?.total ?? 0} (${llmResult.tokens?.prompt ?? 0} prompt + ${llmResult.tokens?.completion ?? 0} completion)`,
					`Cost: $${Number((llmResult.costNano ?? 0n) / 1000000000n).toFixed(6)}`,
					...(llmResult.attachmentsSent
						? [`Attached files: ${llmResult.attachmentsSent}`]
						: []),
					...skippedAttachments.map(
						({ filename, reason }) =>
							`Skipped file "${filename}": ${reason}`,
					),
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

		// file-only examples can have empty/absent input data
		const inputValue = variables["input"] ?? {};
		const inputData =
			typeof inputValue === "object" ? (inputValue["inputData"] ?? {}) : {};

		let inputText = null;
		if (typeof inputData?.text === "string") {
			inputText = inputData.text;
		} else if (typeof inputValue === "string") {
			inputText = inputValue;
		}

		//if no {{..}} template is found, append it at the end anyway
		// (examples that only carry files have no text to append)
		if (!rendered.match(/{{.*}}/) && inputText) {
			rendered += "\n\n" + inputText;
		}

		rendered = rendered.replace(new RegExp("{{text}}", "g"), inputText ?? "");

		const outVars = {
			...variables,
			...(typeof inputValue === "object" ? inputValue : {}),
			...(typeof inputData === "object" ? inputData : {}),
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
}
