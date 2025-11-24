import { HandlerType } from "@prisma/index";
import { BaseHandler } from "./base";
import {
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	ValidateResult,
} from "../types/types";
import { ValidationErrorFactory } from "../helpers/error-factory/validation-error.factory";

/**
 * SCRIPT handler - Executes custom scripts and code
 * For MVP, this is disabled for security. In production, would use sandboxing.
 */
export class ScriptHandler extends BaseHandler {
	readonly handlerType = HandlerType.SCRIPT;

	async execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult> {
		const startTime = Date.now();

		try {
			this.checkCancellation(context);

			// For MVP, script execution is disabled for security
			return this.createGeneralErrorResult(
				"SCRIPT handler is disabled in MVP for security reasons. Use LLM or API handlers instead.",
				Date.now() - startTime,
			);

			// In production, this would:
			// 1. Validate script against allowlist
			// 2. Execute in isolated sandbox
			// 3. Apply resource limits (CPU, memory, time)
			// 4. Capture outputs and logs
		} catch (error) {
			const errorMessage =
				error instanceof Error
					? error.message
					: "Unknown error in SCRIPT handler";
			return this.createGeneralErrorResult(
				errorMessage,
				Date.now() - startTime,
			);
		}
	}

	override validateConfig(config: any): ValidateResult {
		return {
			valid: false,
			errors: [ValidationErrorFactory.createDisabledHandlerError()],
		};
	}

	override getDefaultConfig(): any {
		return {
			disabled: true,
			reason: "Security - use LLM or API handlers instead",
		};
	}
}
