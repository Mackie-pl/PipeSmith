import { HandlerType } from "@prisma/index";
import { BaseHandler } from "./base";
import {
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	ValidateResult,
} from "../types/types";
import { patienceDiffPlus } from "../helpers/patienceDiff";
import { ValidationErrorFactory } from "../helpers/error-factory/validation-error.factory";
import {
	ErrorSeverity,
	ValidateError,
	ValidationErrorCode,
} from "../types/error.types";

/**
 * OUTPUT handler - Final step in pipeline execution
 * Validates final output against scenario expectations and stores results
 */
export class ExitHandler extends BaseHandler {
	readonly handlerType = HandlerType.EXIT;

	async execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult> {
		const startTime = Date.now();

		try {
			this.checkCancellation(context);

			// OUTPUT steps receive input from previous processing steps
			const processedInput = this.mergeDependencyOutputs(
				input.dependencies,
			);

			if (!processedInput) {
				return this.createGeneralErrorResult(
					"EXIT step requires input from previous steps",
					Date.now() - startTime,
				);
			}

			const config = input.step.handlerConfig || {};
			const { validateAgainstScenario = true } = config;

			let validationResult: ValidateResult = {
				valid: true,
				errors: [],
			};

			// Validate against step's input schema
			if (input.step.inputSchema) {
				validationResult = this.validateInput(
					processedInput,
					input.step.inputSchema,
				);
				if (!validationResult.valid) {
					return this.createValidationErrorResult(
						validationResult.errors || [],
						false,
						Date.now() - startTime,
					);
				}
			}

			// Validate against scenario's expected output if enabled
			if (validateAgainstScenario && input.example.expectedOutput !== null && input.example.expectedOutput !== undefined) {
				const expectedOutput: unknown = input.example.expectedOutput;

				// Basic validation - compare structure and types
				const comparisonResult = this.compareWithExpected(
					processedInput,
					expectedOutput,
				);
				if (!comparisonResult.valid) {
					// Log validation errors but don't fail the step
					// AAAAA errors are empty, so nothing is pushed!!!
					validationResult.errors = validationResult.errors ?? [];
					validationResult.errors.push(
						...(comparisonResult.errors ?? []),
					);
					validationResult.valid = false;
					// if (comparisonResult.errorDiff) {
					// 	validationResult.errorDiff = comparisonResult.errorDiff;
					// }
				}
			}

			// Prepare final output
			// const finalOutput = {
			// 	result: processedInput,
			// 	validation: validationResult,
			// 	metadata: {
			// 		exampleId: input.example.id,
			// 		validatedAt: new Date().toISOString(),
			// 		hasExpectedOutput: !!input.example.expectedOutput,
			// 	},
			// };

			// console.log("Final output", finalOutput);

			return this.createSuccessOutput(
				processedInput,
				{
					duration: Date.now() - startTime,
					costNano: 0n, // OUTPUT steps have no cost
					custom: {
						validationPassed: validationResult.valid,
						errorCount: validationResult.errors?.length ?? 0,
					},
				},
				undefined,
				[
					`Processed final output for example ${input.example.id}`,
					...((validationResult.errors?.length || 0) > 0
						? [
								`Validation warnings: ${validationResult.errors?.join(", ")}`,
							]
						: ["Output validation passed"]),
				],
				undefined,
				validationResult.valid,
				validationResult.errors,
			);
		} catch (error) {
			const errorMessage =
				error instanceof Error
					? error.message
					: "Unknown error in OUTPUT handler";
			return this.createGeneralErrorResult(
				errorMessage,
				Date.now() - startTime,
			);
		}
	}

	override validateConfig(config: any): ValidateResult {
		const errors: ValidateError[] = [];

		if (
			config.validateAgainstScenario !== undefined &&
			typeof config.validateAgainstScenario !== "boolean"
		) {
			errors.push(
				ValidationErrorFactory.createTypeMismatchError(
					"boolean",
					typeof config.validateAgainstScenario,
				),
			);
		}

		return {
			valid: errors.length === 0,
			errors: errors.length > 0 ? errors : undefined,
		};
	}

	override getDefaultConfig(): any {
		return {
			validateAgainstScenario: true,
		};
	}

	/**
	 * Compare processed output with expected output using a scalable validation strategy
	 */
	private compareWithExpected(
		actual: any,
		expected: any,
		fieldPath = "output",
	): { valid: boolean; errors?: ValidateError[] } {
		const errors: ValidateError[] = [];

		// Type validation - must match
		if (typeof actual !== typeof expected) {
			errors.push(
				ValidationErrorFactory.createTypeMismatchError(
					typeof expected,
					typeof actual,
					fieldPath,
				),
			);
			// Early return on type mismatch - can't continue validation
			return {
				valid: false,
				errors,
			};
		}

		/**
		 * Null is a value, not a type error - and it must be handled before the
		 * delegation below.
		 *
		 * `typeof null` is "object", so a model answering `null` where the ground
		 * truth holds an object or an array sails past the check above and lands
		 * in validateObject/validateArray, which do `Object.keys(actual)` and
		 * `actual.length` and throw. The step then fails with a TypeError and
		 * reports nothing at all about the comparison it existed to make - the
		 * output is discarded, and a model that answered correctly everywhere
		 * else scores as a total loss on that example.
		 *
		 * Any nullable schema produces this on the first optional field a model
		 * leaves empty, which is to say constantly.
		 */
		if (actual === null || expected === null) {
			if (actual !== expected) {
				errors.push(
					ValidationErrorFactory.createTypeMismatchError(
						expected === null ? "null" : typeof expected,
						actual === null ? "null" : typeof actual,
						fieldPath,
					),
				);
			}
			return {
				valid: errors.length === 0,
				errors: errors.length > 0 ? errors : undefined,
			};
		}

		// Delegate to type-specific validators
		if (typeof expected === "string") {
			const stringErrors = this.validateString(
				actual,
				expected,
				fieldPath,
			);
			errors.push(...stringErrors);
		} else if (
			typeof expected === "object" &&
			expected !== null &&
			Array.isArray(expected)
		) {
			const arrayErrors = this.validateArray(actual, expected, fieldPath);
			errors.push(...arrayErrors);
		} else if (typeof expected === "object" && expected !== null) {
			const objectErrors = this.validateObject(
				actual,
				expected,
				fieldPath,
			);
			errors.push(...objectErrors);
		} else if (typeof expected === "number") {
			const numberErrors = this.validateNumber(
				actual,
				expected,
				fieldPath,
			);
			errors.push(...numberErrors);
		} else if (typeof expected === "boolean") {
			const boolErrors = this.validateBoolean(
				actual,
				expected,
				fieldPath,
			);
			errors.push(...boolErrors);
		}

		return {
			valid: errors.length === 0,
			errors: errors.length > 0 ? errors : undefined,
		};
	}

	/**
	 * Validate string values with comprehensive checks
	 */
	private validateString(
		actual: string,
		expected: string,
		fieldPath: string,
	): ValidateError[] {
		const errors: ValidateError[] = [];

		// Exact match - perfect case
		if (actual === expected) {
			return [];
		}

		// Empty string check
		if (actual.trim().length === 0 && expected.trim().length > 0) {
			errors.push(
				ValidationErrorFactory.createEmptyOutputError(fieldPath),
			);
			return errors; // Don't continue if empty
		}

		// Normalized versions for specific checks
		const actualTrimmed = actual.trim();
		const expectedTrimmed = expected.trim();
		const actualLower = actual.toLowerCase();
		const expectedLower = expected.toLowerCase();
		const actualNoNewlines = actual.replace(/[\r\n]/g, "");
		const expectedNoNewlines = expected.replace(/[\r\n]/g, "");

		// Priority 1: Check for common whitespace issues (warnings)
		if (actualTrimmed === expectedTrimmed) {
			errors.push(
				ValidationErrorFactory.createWhitespaceMismatchError(
					expected,
					actual,
					fieldPath,
				),
			);
			return errors;
		}

		// Priority 2: Check for case sensitivity issues (warnings)
		if (actualLower === expectedLower) {
			errors.push(
				ValidationErrorFactory.createCaseMismatchError(
					expected,
					actual,
					fieldPath,
				),
			);
			return errors;
		}

		// Priority 3: Check for newline character issues (warnings)
		if (actualNoNewlines === expectedNoNewlines) {
			errors.push(
				ValidationErrorFactory.createNewlineMismatchError(
					expected,
					actual,
					fieldPath,
				),
			);
			return errors;
		}

		// Priority 4: Check if it's a JSON string and parse/compare
		try {
			const actualJson = JSON.parse(actual);
			const expectedJson = JSON.parse(expected);
			// Recursively validate JSON content
			const jsonErrors = this.compareWithExpected(
				actualJson,
				expectedJson,
				`${fieldPath} (parsed JSON)`,
			).errors;
			if (jsonErrors) {
				errors.push(...jsonErrors);
			}
			return errors;
		} catch {
			// Not valid JSON, continue with string comparison
		}

		// Priority 5: Generate detailed character-level diff
		const diff = patienceDiffPlus(actual.split(""), expected.split(""));
		if (diff.lines.length > actual.length * 0.2) {
			errors.push(ValidationErrorFactory.createDiffMismatchError(diff));
		} else {
			errors.push(ValidationErrorFactory.createDiffMismatchError(diff));
		}

		return errors;
	}

	/**
	 * Validate object structures recursively
	 */
	private validateObject(
		actual: any,
		expected: any,
		fieldPath: string,
	): ValidateError[] {
		const errors: ValidateError[] = [];

		const expectedKeys = Object.keys(expected);
		const actualKeys = Object.keys(actual);

		// Check for missing required keys
		const missingKeys = expectedKeys.filter(
			(key) => !actualKeys.includes(key),
		);
		if (missingKeys.length > 0) {
			errors.push(
				ValidationErrorFactory.createMissingFieldError(
					missingKeys,
					fieldPath,
				),
			);
		}

		// Recursively validate each expected field
		for (const key of expectedKeys) {
			if (actualKeys.includes(key)) {
				const nestedPath = `${fieldPath}.${key}`;
				const nestedResult = this.compareWithExpected(
					actual[key],
					expected[key],
					nestedPath,
				);
				if (nestedResult.errors) {
					errors.push(...nestedResult.errors);
				}
			}
		}

		return errors;
	}

	/**
	 * Validate array structures recursively
	 */
	private validateArray(
		actual: any[],
		expected: any[],
		fieldPath: string,
	): ValidateError[] {
		const errors: ValidateError[] = [];

		// Check length mismatch
		if (actual.length !== expected.length) {
			errors.push(
				ValidationErrorFactory.createError({
					code: ValidationErrorCode.CONTENT_MISMATCH,
					message: `Array length mismatch at ${fieldPath}`,
					severity: ErrorSeverity.WARNING,
					metadata: {
						fieldPath,
						expected: `array of length ${expected.length}`,
						actual: `array of length ${actual.length}`,
						context: {
							expectedLength: expected.length,
							actualLength: actual.length,
						},
					},
				}),
			);
		}

		// Validate each element
		const minLength = Math.min(actual.length, expected.length);
		for (let i = 0; i < minLength; i++) {
			const elementPath = `${fieldPath}[${i}]`;
			const elementResult = this.compareWithExpected(
				actual[i],
				expected[i],
				elementPath,
			);
			if (elementResult.errors) {
				errors.push(...elementResult.errors);
			}
		}

		return errors;
	}

	/**
	 * Validate number values
	 */
	private validateNumber(
		actual: number,
		expected: number,
		fieldPath: string,
	): ValidateError[] {
		const errors: ValidateError[] = [];

		if (actual !== expected) {
			errors.push(
				ValidationErrorFactory.createContentMismatchError(
					expected,
					actual,
					undefined,
					fieldPath,
				),
			);
		}

		return errors;
	}

	/**
	 * Validate boolean values
	 */
	private validateBoolean(
		actual: boolean,
		expected: boolean,
		fieldPath: string,
	): ValidateError[] {
		const errors: ValidateError[] = [];

		if (actual !== expected) {
			errors.push(
				ValidationErrorFactory.createContentMismatchError(
					expected,
					actual,
					undefined,
					fieldPath,
				),
			);
		}

		return errors;
	}
}
