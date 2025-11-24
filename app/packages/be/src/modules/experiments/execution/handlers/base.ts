import { HandlerType } from "@prisma/index";
import {
	StepHandler,
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	ValidateResult,
} from "../types/types";
import { ValidationErrorFactory } from "../helpers/error-factory/validation-error.factory";
import {
	GeneralErrorCode,
	ValidateError,
	ValidationErrorCode,
} from "../types/error.types";
import { GeneralErrorFactory } from "../helpers/error-factory/general-error.factory";

/**
 * Abstract base class for all step handlers
 * Provides common functionality and enforces interface compliance
 */
export abstract class BaseHandler implements StepHandler {
	abstract readonly handlerType: HandlerType;

	/**
	 * Execute the step with given input and context
	 * Must be implemented by concrete handlers
	 */
	abstract execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult>;

	/**
	 * Validate handler configuration
	 * Override in concrete handlers for specific validation
	 */
	validateConfig(config: any): ValidateResult {
		if (!config || typeof config !== "object") {
			return {
				valid: false,
				errors: [
					ValidationErrorFactory.createTypeMismatchError(
						"object",
						typeof config,
					),
				],
			};
		}
		return { valid: true };
	}

	/**
	 * Get default configuration for this handler type
	 * Override in concrete handlers
	 */
	getDefaultConfig(): any {
		return {};
	}

	/**
	 * Validate input against schema if provided
	 */
	protected validateInput(
		input: any,
		schema?: any,
	): { valid: boolean; errors?: ValidateError[] } {
		if (!schema) {
			return { valid: true };
		}

		// Basic validation - in production, use a proper JSON schema validator
		if (schema.type === "object" && typeof input !== "object") {
			return {
				valid: false,
				errors: [
					ValidationErrorFactory.createTypeMismatchError(
						"object",
						typeof input,
					),
				],
			};
		}

		if (schema.required && Array.isArray(schema.required)) {
			const missing = schema.required.filter(
				(key: string) => !(key in input),
			);
			if (missing.length > 0) {
				return {
					valid: false,
					errors: [
						ValidationErrorFactory.createMissingFieldError(missing),
					],
				};
			}
		}

		return { valid: true };
	}

	/**
	 * Validate output against schema
	 */
	protected validateOutput(
		output: any,
		schema: any,
	): { valid: boolean; errors?: ValidateError[] } {
		return this.validateInput(output, schema);
	}

	protected createValidationErrorResult(
		error: string | ValidateError[],
		isOutput = true,
		duration = 0,
	): HandlerResult {
		const errObjArr =
			typeof error === "string"
				? [
						ValidationErrorFactory.createError({
							code: ValidationErrorCode.UNKNOWN,
							message: error,
						}),
					]
				: error;
		return {
			handlerType: this.handlerType,
			data: null,
			success: true,
			...(isOutput
				? { outputValid: false, outputErrors: errObjArr }
				: { inputValid: false, inputErrors: errObjArr }),
			metrics: {
				duration,
				costNano: 0n,
			},
		};
	}

	protected createGeneralErrorResult(
		error: string,
		duration = 0,
	): HandlerResult {
		return {
			handlerType: this.handlerType,
			data: null,
			success: false,
			generalErrors: [
				GeneralErrorFactory.createError({
					code: GeneralErrorCode.UNKNOWN,
					message: error,
				}),
			],
			metrics: {
				duration,
				costNano: 0n,
			},
			logs: [error],
		};
	}

	/**
	 * Create a standardized success output
	 */
	protected createSuccessOutput(
		data: any,
		metrics: Partial<HandlerResult["metrics"]> = {},
		assets?: HandlerResult["assets"],
		logs?: string[],
		custom?: HandlerResult["custom"],
		outputValid?: boolean,
		outputErrors?: ValidateError[],
	): HandlerResult {
		return {
			handlerType: this.handlerType,
			data,
			success: true,
			metrics: {
				duration: 0,
				costNano: 0n,
				...metrics,
			},
			assets,
			logs,
			custom,
			outputValid,
			outputErrors,
		};
	}

	/**
	 * Check if execution should be cancelled
	 */
	protected checkCancellation(context: ExecutionContext): void {
		if (context.cancellationToken.signal.aborted) {
			throw new Error("Execution was cancelled");
		}
	}

	/**
	 * Merge dependency outputs based on step configuration
	 */
	protected mergeDependencyOutputs(dependencies: Record<number, any>): any {
		const dependencyIds = Object.keys(dependencies).map(Number);

		if (dependencyIds.length === 0) {
			return null;
		}

		if (dependencyIds.length === 1) {
			return dependencies[dependencyIds[0]];
		}

		// For multiple dependencies, create a merged object
		const merged: any = {};
		const byStep: Record<number, any> = {};

		for (const [stepId, output] of Object.entries(dependencies)) {
			const numericStepId = Number(stepId);
			byStep[numericStepId] = output;

			// Shallow merge if output is an object
			if (
				output &&
				typeof output === "object" &&
				!Array.isArray(output)
			) {
				Object.assign(merged, output);
			}
		}

		return {
			...merged,
			_byStep: byStep,
		};
	}
}
