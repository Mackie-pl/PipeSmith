import { BaseHandler } from "./base";
import {
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	ValidateResult,
} from "../types/types";
import { HandlerType } from "@prisma/index";

/**
 * INPUT handler - Entry point for pipeline execution
 * Processes example data and makes it available to downstream steps
 */
export class EntryHandler extends BaseHandler {
	readonly handlerType = HandlerType.ENTRY;

	async execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult> {
		const startTime = Date.now();

		try {
			this.checkCancellation(context);

			// INPUT steps receive data from the Example, not from dependencies
			const { example } = input;

			// Validate that we have example data
			if (!example) {
				return this.createGeneralErrorResult(
					"ENTRY step requires example data",
					Date.now() - startTime,
				);
			}

			// Prepare the standardized output format
			const outputData = {
				inputData: example.inputData,
				files: example.files.map((file) => ({
					id: file.id,
					filename: file.filename,
					storageKey: file.storageKey,
					sourceUrl: file.sourceUrl,
					mimeType: file.mimeType,
				})),
				metadata: example.metadata || {},
				exampleId: example.id,
			};

			// Validate against output schema if provided
			const outputValidation = this.validateOutput(
				outputData,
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
				outputData,
				{
					duration: Date.now() - startTime,
					costNano: 0n, // INPUT steps have no cost
				},
				undefined,
				[
					`Processed example ${example.id} with ${example.files.length} files`,
				],
			);
		} catch (error) {
			const errorMessage =
				error instanceof Error
					? error.message
					: "Unknown error in INPUT handler";
			return this.createGeneralErrorResult(
				errorMessage,
				Date.now() - startTime,
			);
		}
	}

	override validateConfig(config: any): ValidateResult {
		// INPUT handlers typically don't need configuration
		return { valid: true };
	}

	override getDefaultConfig(): any {
		return {
			// No configuration needed for INPUT steps
		};
	}
}
