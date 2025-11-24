// import { HandlerType } from "@prisma/index";
// import { BaseHandler } from "./base";
// import {
// 	HandlerInput,
// 	HandlerResult,
// 	ExecutionContext,
// 	ValidateResult,
// } from "../types/types";
// import { ValidateError } from "../types/error.types";

// /**
//  * VISION handler - Processes images using Vision Language Models
//  * Supports image analysis, OCR, and multimodal understanding
//  */
// export class VisionHandler extends BaseHandler {
// 	readonly handlerType = HandlerType.VISION;

// 	async execute(
// 		input: HandlerInput,
// 		context: ExecutionContext,
// 	): Promise<HandlerResult> {
// 		const startTime = Date.now();

// 		try {
// 			this.checkCancellation(context);

// 			// Validate model configuration
// 			if (!input.model?.variant) {
// 				return this.createGeneralErrorResult(
// 					"VISION handler requires a model variant configuration",
// 					Date.now() - startTime,
// 				);
// 			}

// 			const config = input.step.handlerConfig || {};
// 			const {
// 				systemPrompt = "You are a helpful AI assistant that can analyze images.",
// 				promptTemplate = "Analyze this image: {{input}}",
// 				temperature = 0.7,
// 				maxTokens = 1000,
// 				detail = "auto", // "low", "high", "auto"
// 				includeTextInput = true,
// 			} = config;

// 			// Validate configuration
// 			const configValidation = this.validateConfig(config);
// 			if (!configValidation.valid) {
// 				return this.createGeneralErrorResult(
// 					`Configuration validation failed: ${configValidation.errors?.join(", ")}`,
// 					Date.now() - startTime,
// 				);
// 			}

// 			// Prepare input data
// 			const processedInput = this.mergeDependencyOutputs(
// 				input.dependencies,
// 			);
// 			const inputData = processedInput || input.example.inputData;

// 			// Get image files from input
// 			const imageFiles = this.extractImageFiles(input);
// 			if (imageFiles.length === 0) {
// 				return this.createErrorOutput(
// 					"VISION handler requires at least one image file",
// 					Date.now() - startTime,
// 				);
// 			}

// 			// Render prompt template
// 			const textPrompt = this.renderPromptTemplate(promptTemplate, {
// 				input: inputData,
// 				example: input.example,
// 				dependencies: input.dependencies,
// 			});

// 			// Execute vision request
// 			const visionResult = await this.executeVisionRequest({
// 				provider: input.model.variant.provider,
// 				modelName: input.model.name,
// 				systemPrompt,
// 				textPrompt: includeTextInput ? textPrompt : "",
// 				imageFiles,
// 				temperature,
// 				maxTokens,
// 				detail,
// 				context,
// 			});

// 			if (!visionResult.success) {
// 				return this.createErrorOutput(
// 					visionResult.error || "Vision request failed",
// 					Date.now() - startTime,
// 				);
// 			}

// 			// Validate output against schema
// 			const outputValidation = this.validateOutput(
// 				visionResult.data,
// 				input.step.outputSchema,
// 			);
// 			if (!outputValidation.valid) {
// 				return this.createErrorOutput(
// 					`Output validation failed: ${outputValidation.errors?.join(", ")}`,
// 					Date.now() - startTime,
// 				);
// 			}

// 			return this.createSuccessOutput(
// 				visionResult.data,
// 				{
// 					duration: Date.now() - startTime,
// 					tokens: visionResult.tokens,
// 					costMicro: visionResult.costMicro,
// 					custom: {
// 						modelUsed: input.model.name,
// 						providerId: input.model.variant.provider.id,
// 						imagesProcessed: imageFiles.length,
// 						detail,
// 					},
// 				},
// 				undefined,
// 				[
// 					`Vision request completed using ${input.model.name}`,
// 					`Processed ${imageFiles.length} image(s)`,
// 					`Tokens: ${visionResult.tokens?.total || 0}`,
// 					`Cost: $${((visionResult.costMicro || 0) / 1_000_000).toFixed(6)}`,
// 				],
// 			);
// 		} catch (error) {
// 			const errorMessage =
// 				error instanceof Error
// 					? error.message
// 					: "Unknown error in VISION handler";
// 			return this.createErrorOutput(errorMessage, Date.now() - startTime);
// 		}
// 	}

// 	override validateConfig(config: any): ValidateResult {
// 		const errors: ValidateError[] = [];

// 		// TODO this should not be vision lol
// 		// if (config.temperature !== undefined) {
// 		// 	if (
// 		// 		typeof config.temperature !== "number" ||
// 		// 		config.temperature < 0 ||
// 		// 		config.temperature > 2
// 		// 	) {
// 		// 		errors.push("temperature must be a number between 0 and 2");
// 		// 	}
// 		// }

// 		// if (config.maxTokens !== undefined) {
// 		// 	if (typeof config.maxTokens !== "number" || config.maxTokens < 1) {
// 		// 		errors.push("maxTokens must be a positive number");
// 		// 	}
// 		// }

// 		// if (config.detail !== undefined) {
// 		// 	if (!["low", "high", "auto"].includes(config.detail)) {
// 		// 		errors.push('detail must be "low", "high", or "auto"');
// 		// 	}
// 		// }

// 		// if (
// 		// 	config.includeTextInput !== undefined &&
// 		// 	typeof config.includeTextInput !== "boolean"
// 		// ) {
// 		// 	errors.push("includeTextInput must be a boolean");
// 		// }

// 		return {
// 			valid: errors.length === 0,
// 			errors: errors.length > 0 ? errors : undefined,
// 		};
// 	}

// 	override getDefaultConfig(): any {
// 		return {
// 			systemPrompt:
// 				"You are a helpful AI assistant that can analyze images.",
// 			promptTemplate: "Analyze this image: {{input}}",
// 			temperature: 0.7,
// 			maxTokens: 1000,
// 			detail: "auto",
// 			includeTextInput: true,
// 		};
// 	}

// 	/**
// 	 * Extract image files from input
// 	 */
// 	private extractImageFiles(input: HandlerInput): Array<{
// 		id: number;
// 		filename: string;
// 		storageKey: string | null;
// 		sourceUrl: string | null;
// 		mimeType: string | null;
// 	}> {
// 		const imageTypes = [
// 			"image/jpeg",
// 			"image/jpg",
// 			"image/png",
// 			"image/gif",
// 			"image/webp",
// 		];

// 		return input.example.files.filter(
// 			(file) =>
// 				file.mimeType &&
// 				imageTypes.includes(file.mimeType.toLowerCase()),
// 		);
// 	}

// 	/**
// 	 * Render prompt template with variables
// 	 */
// 	private renderPromptTemplate(
// 		template: string,
// 		variables: Record<string, any>,
// 	): string {
// 		let rendered = template;

// 		for (const [key, value] of Object.entries(variables)) {
// 			const placeholder = `{{${key}}}`;
// 			const replacement =
// 				typeof value === "string" ? value : JSON.stringify(value);
// 			rendered = rendered.replace(
// 				new RegExp(placeholder, "g"),
// 				replacement,
// 			);
// 		}

// 		return rendered;
// 	}

// 	/**
// 	 * Execute vision request via provider API
// 	 */
// 	private async executeVisionRequest(params: {
// 		provider: any;
// 		modelName: string;
// 		systemPrompt: string;
// 		textPrompt: string;
// 		imageFiles: Array<{
// 			id: number;
// 			filename: string;
// 			storageKey: string | null;
// 			sourceUrl: string | null;
// 			mimeType: string | null;
// 		}>;
// 		temperature: number;
// 		maxTokens: number;
// 		detail: string;
// 		context: ExecutionContext;
// 	}): Promise<{
// 		success: boolean;
// 		data?: any;
// 		tokens?: { prompt: number; completion: number; total: number };
// 		costMicro?: number;
// 		error?: string;
// 	}> {
// 		const {
// 			provider,
// 			modelName,
// 			systemPrompt,
// 			textPrompt,
// 			imageFiles,
// 			temperature,
// 			maxTokens,
// 			detail,
// 			context,
// 		} = params;

// 		try {
// 			this.checkCancellation(context);

// 			if (!provider.isOpenAICompatible) {
// 				throw new Error(
// 					`Provider ${provider.name} is not OpenAI compatible`,
// 				);
// 			}

// 			// Prepare message content with images
// 			const messageContent: any[] = [];

// 			// Add text if provided
// 			if (textPrompt) {
// 				messageContent.push({
// 					type: "text",
// 					text: textPrompt,
// 				});
// 			}

// 			// Add images
// 			for (const imageFile of imageFiles) {
// 				// For now, use URL if available, otherwise indicate file needs to be loaded
// 				if (imageFile.sourceUrl) {
// 					messageContent.push({
// 						type: "image_url",
// 						image_url: {
// 							url: imageFile.sourceUrl,
// 							detail,
// 						},
// 					});
// 				} else if (imageFile.storageKey) {
// 					// In a real implementation, you'd load the file and convert to base64
// 					messageContent.push({
// 						type: "text",
// 						text: `[Image file: ${imageFile.filename} - storage key: ${imageFile.storageKey}]`,
// 					});
// 				}
// 			}

// 			const messages = [
// 				...(systemPrompt
// 					? [{ role: "system", content: systemPrompt }]
// 					: []),
// 				{ role: "user", content: messageContent },
// 			];

// 			const requestBody = {
// 				model: modelName,
// 				messages,
// 				temperature,
// 				max_tokens: maxTokens,
// 			};

// 			// Make API request
// 			const response = await fetch(
// 				`${provider.baseUrl}/v1/chat/completions`,
// 				{
// 					method: "POST",
// 					headers: {
// 						"Content-Type": "application/json",
// 						Authorization: `Bearer ${provider.apiKey}`,
// 					},
// 					body: JSON.stringify(requestBody),
// 					signal: context.cancellationToken.signal,
// 				},
// 			);

// 			if (!response.ok) {
// 				const errorText = await response.text();
// 				throw new Error(
// 					`Vision API request failed: ${response.status} ${errorText}`,
// 				);
// 			}

// 			const result = await response.json();

// 			const content = result.choices?.[0]?.message?.content;
// 			if (!content) {
// 				throw new Error("No content in vision response");
// 			}

// 			// Extract token usage
// 			const usage = result.usage || {};
// 			const tokens = {
// 				prompt: usage.prompt_tokens || 0,
// 				completion: usage.completion_tokens || 0,
// 				total: usage.total_tokens || 0,
// 			};

// 			// Calculate cost (higher for vision models)
// 			const costMicro = tokens.total * 50; // $0.00005 per token as example

// 			return {
// 				success: true,
// 				data: content,
// 				tokens,
// 				costMicro,
// 			};
// 		} catch (error) {
// 			return {
// 				success: false,
// 				error:
// 					error instanceof Error
// 						? error.message
// 						: "Unknown vision error",
// 			};
// 		}
// 	}
// }
