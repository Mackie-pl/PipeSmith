import { StepHandler, ValidateResult } from "../types/types";
import { EntryHandler } from "./entry";
import { ExitHandler } from "./exit";
import { LLMHandler } from "./llm/llm";
// VISION is reserved for traditional ML vision models and is not implemented
// yet - multimodal (image/PDF) LLM input goes through the LLM handler.
import { ScriptHandler } from "./script";
import { APIHandler } from "./api";
import { HandlerType } from "@prisma/index";

/**
 * Handler registry for all step types
 */
export class HandlerRegistry {
	private static handlers = new Map<HandlerType, StepHandler>([
		[HandlerType.ENTRY, new EntryHandler()],
		[HandlerType.EXIT, new ExitHandler()],
		[HandlerType.LLM, new LLMHandler()],
		[HandlerType.SCRIPT, new ScriptHandler()],
		[HandlerType.API, new APIHandler()],
	]);

	/**
	 * Get handler for specific step type
	 */
	static getHandler(handlerType: HandlerType): StepHandler {
		const handler = this.handlers.get(handlerType);
		if (!handler) {
			throw new Error(`No handler registered for type: ${handlerType}`);
		}
		return handler;
	}

	/**
	 * Get all available handler types
	 */
	static getAvailableTypes(): HandlerType[] {
		return Array.from(this.handlers.keys());
	}

	/**
	 * Validate configuration for a specific handler type
	 */
	static validateConfig(
		handlerType: HandlerType,
		config: any,
	): ValidateResult {
		const handler = this.getHandler(handlerType);
		return handler.validateConfig(config);
	}

	/**
	 * Get default configuration for a specific handler type
	 */
	static getDefaultConfig(handlerType: HandlerType): any {
		const handler = this.getHandler(handlerType);
		return handler.getDefaultConfig();
	}
}

// Export all handlers for direct use if needed
export {
	EntryHandler as InputHandler,
	ExitHandler as OutputHandler,
	LLMHandler,
	ScriptHandler,
	APIHandler,
};

export * from "./base";
