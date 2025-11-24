import {
	ErrorSeverity,
	GeneralError,
	GeneralErrorCode,
} from "../../types/error.types";
import { BaseErrorFactory } from "./base-error.factory";

/**
 * Utility functions for creating validation errors
 */
export class GeneralErrorFactory extends BaseErrorFactory {
	static override createError(input: {
		code: GeneralErrorCode;
		message: string;
		severity?: ErrorSeverity;
		// metadata?: ValidationErrorMetadata;
		// nestedErrors?: ValidateError[];
	}): GeneralError {
		return {
			id: super.generateId(),
			code: input.code,
			type: "general",
			message: input.message,
			severity: input.severity || ErrorSeverity.ERROR,
			metadata: undefined,
			timestamp: new Date().toISOString(),
			// nestedErrors: input.nestedErrors,
		};
	}

	// static createEmptyStringError(): ValidateError {
	// 	return this.createError({
	// 		code: ValidationErrorCode.EMPTY_STRING,
	// 		message: "Empty string detected",
	// 	});
	// }
}
