/**
 * Error codes for different types of validation errors
 */
export enum ValidationErrorCode {
	// Type validation errors
	TYPE_MISMATCH = "TYPE_MISMATCH",
	INVALID_FORMAT = "INVALID_FORMAT",

	// Structure validation errors
	MISSING_REQUIRED_FIELD = "MISSING_REQUIRED_FIELD",
	UNEXPECTED_FIELD = "UNEXPECTED_FIELD",
	INVALID_FIELD_TYPE = "INVALID_FIELD_TYPE",

	// Content validation errors
	EMPTY_OUTPUT = "EMPTY_OUTPUT",
	CASE_MISMATCH = "CASE_MISMATCH",
	WHITESPACE_MISMATCH = "WHITESPACE_MISMATCH",
	NEWLINE_MISMATCH = "NEWLINE_MISMATCH",
	CONTENT_MISMATCH = "CONTENT_MISMATCH",
	EMPTY_STRING = "EMPTY_STRING",
	DISABLED_HANDLER = "DISABLED_HANDLER",
	INVALID_TEMPERATURE = "INVALID_TEMPERATURE",
	INVALID_MAX_TOKENS = "INVALID_MAX_TOKENS",
	INVALID_PROMPT_TEMPLATE = "INVALID_PROMPT_TEMPLATE",
	INVALID_STRUCTURED_OUTPUT = "INVALID_STRUCTURED_OUTPUT",
	// Content validation errors
	CONFIG_VALUE_MISMATCH = "CONFIG_VALUE_MISMATCH",
	DIFF_MISMATCH = "DIFF_MISMATCH",
	UNKNOWN = "UNKNOWN",
	VALUE_MISMATCH = "VALUE_MISMATCH",

	// Schema validation errors
	// SCHEMA_VALIDATION_FAILED = "SCHEMA_VALIDATION_FAILED",
	// INVALID_JSON = "INVALID_JSON",

	// // Custom validation errors
	// CUSTOM_VALIDATION_FAILED = "CUSTOM_VALIDATION_FAILED",
	// BUSINESS_RULE_VIOLATION = "BUSINESS_RULE_VIOLATION",
}

export enum GeneralErrorCode {
	UNKNOWN = "UNKNOWN",
}

/**
 * Severity levels for validation errors
 */
export enum ErrorSeverity {
	ERROR = "error",
	WARNING = "warning",
	INFO = "info",
}

/**
 * Helper type for creating validation errors with required fields
 */
export type CreateValidateErrorInput = {
	code: ValidationErrorCode;
	message: string;
	severity?: ErrorSeverity;
	metadata?: ValidationErrorMetadata;
	// nestedErrors?: ValidateError[];
};

import { Value } from "@sinclair/typebox/value";
import { t, type Static } from "elysia";

// Typebox schemas

export const ValidationErrorCodeSchema = t.Enum(ValidationErrorCode);

export const GeneralErrorCodeSchema = t.Enum(GeneralErrorCode);

export const ErrorSeveritySchema = t.Enum(ErrorSeverity);

export const ValidationErrorMetadataSchema = t.Object({
	fieldPath: t.Optional(t.String()),
	expected: t.Optional(t.Any()),
	actual: t.Optional(t.Any()),
	context: t.Optional(t.Record(t.String(), t.Any())),
	diff: t.Optional(t.Any()), // Diff type from patienceDiff
	position: t.Optional(
		t.Object({
			line: t.Optional(t.Number()),
			column: t.Optional(t.Number()),
			offset: t.Optional(t.Number()),
		}),
	),
});

export type ValidationErrorMetadata = Static<
	typeof ValidationErrorMetadataSchema
>;

export const ValidateErrorSchema = t.Object({
	id: t.String(),
	type: t.Literal("validate"),
	code: ValidationErrorCodeSchema,
	message: t.String(),
	severity: ErrorSeveritySchema,
	metadata: t.Optional(ValidationErrorMetadataSchema),
	timestamp: t.String(),
	// nestedErrors: t.Optional(t.Array(t.Recursive(This => ValidateErrorSchema))), // Uncomment for recursive
});

// Type inference
export type ValidateError = Static<typeof ValidateErrorSchema>;

export const ValidateErrorArraySchema = t.Array(ValidateErrorSchema);

export const GeneralErrorSchema = t.Composite([
	t.Omit(ValidateErrorSchema, ["type", "code"]),
	t.Object({
		type: t.Literal("general"),
		code: GeneralErrorCodeSchema,
	}),
]);

// Type inference
export type GeneralError = Static<typeof GeneralErrorSchema>;

export function isGeneralError(error: unknown): error is GeneralError {
	return Value.Check(GeneralErrorSchema, error);
}

export const ErrorSchema = t.Union([ValidateErrorSchema, GeneralErrorSchema]);

// Type inference
export type Error = Static<typeof ErrorSchema>;
