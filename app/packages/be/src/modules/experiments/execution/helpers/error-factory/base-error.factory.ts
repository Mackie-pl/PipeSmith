import { Error, ErrorSeverity } from "../../types/error.types";

/**
 * Utility functions for creating validation errors
 */
export class BaseErrorFactory {
	protected static generateId(): string {
		return `err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
	}

	static createError(input: {
		code: Error["code"];
		message: string;
		severity?: Error["severity"];
		metadata?: any;
		// nestedErrors?: ValidateError[];
	}): Error {
		return {
			id: this.generateId(),
			code: input.code as any,
			type: "validate",
			message: input.message,
			severity: input.severity || ErrorSeverity.ERROR,
			metadata: input.metadata,
			timestamp: new Date().toISOString(),
			// nestedErrors: input.nestedErrors,
		};
	}
}
