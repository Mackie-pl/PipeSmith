import {
	ErrorSeverity,
	ValidateError,
	ValidationErrorCode,
	ValidationErrorMetadata,
} from "../../types/error.types";
import { Diff } from "../patienceDiff";
import { BaseErrorFactory } from "./base-error.factory";

/**
 * Utility functions for creating validation errors
 */
export class ValidationErrorFactory extends BaseErrorFactory {
	static createConfigValueError(
		fieldPath: string[],
		allowedValues: string[],
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.CONFIG_VALUE_MISMATCH,
			message: `Invalid value for field ${fieldPath.join(", ")}. Allowed values: ${allowedValues.join(", ")}`,
		});
	}
	static createDisabledHandlerError(): ValidateError {
		return this.createError({
			code: ValidationErrorCode.DISABLED_HANDLER,
			message: "Handler is disabled in MVP for security reasons",
		});
	}

	static override createError(input: {
		code: ValidationErrorCode;
		message: string;
		severity?: ErrorSeverity;
		metadata?: ValidationErrorMetadata;
		// nestedErrors?: ValidateError[];
	}): ValidateError {
		return {
			id: super.generateId(),
			code: input.code,
			type: "validate",
			message: input.message,
			severity: input.severity || ErrorSeverity.ERROR,
			metadata: input.metadata,
			timestamp: new Date().toISOString(),
			// nestedErrors: input.nestedErrors,
		};
	}

	static createEmptyStringError(): ValidateError {
		return this.createError({
			code: ValidationErrorCode.EMPTY_STRING,
			message: "Empty string detected",
		});
	}

	static createTypeMismatchError(
		expected: string,
		actual: string,
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.TYPE_MISMATCH,
			message: `Type mismatch: expected ${expected}, got ${actual}`,
			metadata: {
				fieldPath,
				expected,
				actual,
			},
		});
	}

	static createMissingFieldError(
		fieldName: string | string[],
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.MISSING_REQUIRED_FIELD,
			message: `Missing required field: ${Array.isArray(fieldName) ? fieldName.join(", ") : fieldName}`,
			metadata: {
				fieldPath:
					fieldPath ||
					(Array.isArray(fieldName)
						? fieldName.join(", ")
						: fieldName),
				expected: `field '${fieldName}' to be present`,
				actual: "field not found",
			},
		});
	}

	static createContentMismatchError(
		expected: any,
		actual: any,
		diff?: Diff,
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.CONTENT_MISMATCH,
			message: `Content does not match expected value`,
			severity: ErrorSeverity.WARNING,
			metadata: {
				fieldPath,
				expected,
				actual,
				diff,
			},
		});
	}

	static createCaseMismatchError(
		expected: string,
		actual: string,
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.CASE_MISMATCH,
			message: `Case mismatch detected`,
			severity: ErrorSeverity.WARNING,
			metadata: {
				fieldPath,
				expected,
				actual,
				context: {
					suggestion: "Consider normalizing case before comparison",
				},
			},
		});
	}

	static createWhitespaceMismatchError(
		expected: string,
		actual: string,
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.WHITESPACE_MISMATCH,
			message: `Whitespace mismatch detected`,
			severity: ErrorSeverity.WARNING,
			metadata: {
				fieldPath,
				expected,
				actual,
				context: {
					suggestion:
						"Consider trimming whitespace before comparison",
				},
			},
		});
	}

	static createNewlineMismatchError(
		expected: string,
		actual: string,
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.NEWLINE_MISMATCH,
			message: `Newline character mismatch detected`,
			severity: ErrorSeverity.WARNING,
			metadata: {
				fieldPath,
				expected,
				actual,
				context: {
					suggestion:
						"Consider normalizing line endings before comparison",
				},
			},
		});
	}

	static createEmptyOutputError(fieldPath?: string): ValidateError {
		return this.createError({
			code: ValidationErrorCode.EMPTY_OUTPUT,
			message: `Output is empty but expected output is not`,
			metadata: {
				fieldPath,
				expected: "non-empty output",
				actual: "empty output",
			},
		});
	}

	static createDiffMismatchError(diff: Diff): ValidateError {
		return this.createError({
			code: ValidationErrorCode.DIFF_MISMATCH,
			message: `Diff mismatch detected`,
			severity: ErrorSeverity.WARNING,
			metadata: {
				diff,
			},
		});
	}

	static createValueMismatchError(
		expected: string,
		actual: string,
		fieldPath?: string,
	): ValidateError {
		return this.createError({
			code: ValidationErrorCode.VALUE_MISMATCH,
			message: `Output value mismatch: expected "${expected}" but got "${actual}"`,
			metadata: {
				fieldPath,
				expected,
				actual,
			},
		});
	}
}
