import { HandlerType } from "@prisma/index";
import { BaseHandler } from "./base";
import {
	HandlerInput,
	HandlerResult,
	ExecutionContext,
	ValidateResult,
} from "../types/types";
import { ValidateError } from "../types/error.types";
import { ValidationErrorFactory } from "../helpers/error-factory/validation-error.factory";

/**
 * API handler - Makes HTTP requests to external APIs
 * Supports REST APIs with configurable methods, headers, and request/response mapping
 */
export class APIHandler extends BaseHandler {
	readonly handlerType = HandlerType.API;

	async execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult> {
		const startTime = Date.now();

		try {
			this.checkCancellation(context);

			const config = input.step.handlerConfig || {};
			const {
				url,
				method = "POST",
				headers = {},
				requestMapping = "{{input}}",
				responseMapping = "{{response}}",
				timeout = 30000,
				retries = 0,
			} = config;

			// Validate configuration
			const configValidation = this.validateConfig(config);
			if (!configValidation.valid) {
				return this.createGeneralErrorResult(
					`Configuration validation failed: ${configValidation.errors?.join(", ")}`,
					Date.now() - startTime,
				);
			}

			// Prepare input data
			const processedInput = this.mergeDependencyOutputs(
				input.dependencies,
			);
			const inputData = processedInput || input.example.inputData;

			// Map request body
			const requestBody = this.mapRequest(requestMapping, {
				input: inputData,
				example: input.example,
				dependencies: input.dependencies,
			});

			// Execute API request with retries
			const apiResult = await this.executeAPIRequest({
				url,
				method,
				headers,
				body: requestBody,
				timeout,
				retries,
				context,
			});

			if (!apiResult.success) {
				return this.createGeneralErrorResult(
					apiResult.error || "API request failed",
					Date.now() - startTime,
				);
			}

			// Map response
			const mappedResponse = this.mapResponse(
				responseMapping,
				apiResult.data,
			);

			// Validate output against schema
			const outputValidation = this.validateOutput(
				mappedResponse,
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
				mappedResponse,
				{
					duration: Date.now() - startTime,
					costNano: 0n, // External API costs would be tracked separately
					custom: {
						url,
						method,
						statusCode: apiResult.statusCode,
						attempts: apiResult.attempts,
					},
				},
				undefined,
				[
					`API request completed: ${method} ${url}`,
					`Status: ${apiResult.statusCode}`,
					`Attempts: ${apiResult.attempts}`,
				],
			);
		} catch (error) {
			const errorMessage =
				error instanceof Error
					? error.message
					: "Unknown error in API handler";
			return this.createGeneralErrorResult(
				errorMessage,
				Date.now() - startTime,
			);
		}
	}

	override validateConfig(config: any): ValidateResult {
		const errors: ValidateError[] = [];

		if (!config.url || typeof config.url !== "string") {
			errors.push(
				ValidationErrorFactory.createMissingFieldError(["url"]),
			);
		}

		if (
			config.method &&
			!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(
				config.method.toUpperCase(),
			)
		) {
			errors.push(
				ValidationErrorFactory.createConfigValueError(
					["method"],
					["GET", "POST", "PUT", "PATCH", "DELETE"],
				),
			);
		}

		if (config.timeout !== undefined) {
			if (typeof config.timeout !== "number" || config.timeout < 1000) {
				errors.push(
					ValidationErrorFactory.createConfigValueError(
						["timeout"],
						[">= 1000ms"],
					),
				);
			}
		}

		if (config.retries !== undefined) {
			if (
				typeof config.retries !== "number" ||
				config.retries < 0 ||
				config.retries > 5
			) {
				errors.push(
					ValidationErrorFactory.createConfigValueError(
						["retries"],
						[">= 0", "<= 5"],
					),
				);
			}
		}

		return {
			valid: errors.length === 0,
			errors: errors.length > 0 ? errors : undefined,
		};
	}

	override getDefaultConfig(): any {
		return {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			requestMapping: "{{input}}",
			responseMapping: "{{response}}",
			timeout: 30000,
			retries: 0,
		};
	}

	/**
	 * Map request data using template
	 */
	private mapRequest(template: string, variables: Record<string, any>): any {
		if (template === "{{input}}") {
			return variables["input"];
		}

		// Simple template rendering
		let mapped = template;
		for (const [key, value] of Object.entries(variables)) {
			const placeholder = `{{${key}}}`;
			const replacement =
				typeof value === "string" ? value : JSON.stringify(value);
			mapped = mapped.replace(new RegExp(placeholder, "g"), replacement);
		}

		try {
			return JSON.parse(mapped);
		} catch {
			return mapped;
		}
	}

	/**
	 * Map response data using template
	 */
	private mapResponse(template: string, response: any): any {
		if (template === "{{response}}") {
			return response;
		}

		// Simple template rendering
		let mapped = template;
		const placeholder = "{{response}}";
		const replacement =
			typeof response === "string" ? response : JSON.stringify(response);
		mapped = mapped.replace(new RegExp(placeholder, "g"), replacement);

		try {
			return JSON.parse(mapped);
		} catch {
			return mapped;
		}
	}

	/**
	 * Execute API request with retries
	 */
	private async executeAPIRequest(params: {
		url: string;
		method: string;
		headers: Record<string, string>;
		body: any;
		timeout: number;
		retries: number;
		context: ExecutionContext;
	}): Promise<{
		success: boolean;
		data?: any;
		statusCode?: number;
		attempts: number;
		error?: string;
	}> {
		const { url, method, headers, body, timeout, retries, context } =
			params;

		let lastError: string = "";
		let attempts = 0;

		for (let attempt = 0; attempt <= retries; attempt++) {
			attempts = attempt + 1;

			try {
				this.checkCancellation(context);

				const controller = new AbortController();
				const timeoutId = setTimeout(() => controller.abort(), timeout);

				// Combine cancellation signals
				const combinedSignal = this.combineAbortSignals([
					context.cancellationToken.signal,
					controller.signal,
				]);

				const response = await fetch(url, {
					method: method.toUpperCase(),
					headers: {
						"Content-Type": "application/json",
						...headers,
					},
					body:
						method.toUpperCase() !== "GET"
							? JSON.stringify(body)
							: undefined,
					signal: combinedSignal,
				});

				clearTimeout(timeoutId);

				if (!response.ok) {
					const errorText = await response.text();
					lastError = `HTTP ${response.status}: ${errorText}`;

					// Don't retry on client errors (4xx)
					if (response.status >= 400 && response.status < 500) {
						break;
					}

					continue;
				}

				const contentType = response.headers.get("content-type");
				let data: any;

				if (contentType?.includes("application/json")) {
					data = await response.json();
				} else {
					data = await response.text();
				}

				return {
					success: true,
					data,
					statusCode: response.status,
					attempts,
				};
			} catch (error) {
				lastError =
					error instanceof Error
						? error.message
						: "Unknown API error";

				// Don't retry on cancellation
				if (error instanceof Error && error.name === "AbortError") {
					break;
				}

				// Wait before retry (exponential backoff)
				if (attempt < retries) {
					await new Promise((resolve) =>
						setTimeout(resolve, Math.pow(2, attempt) * 1000),
					);
				}
			}
		}

		return {
			success: false,
			error: lastError,
			attempts,
		};
	}

	/**
	 * Combine multiple AbortSignals
	 */
	private combineAbortSignals(signals: AbortSignal[]): AbortSignal {
		const controller = new AbortController();

		for (const signal of signals) {
			if (signal.aborted) {
				controller.abort();
				break;
			}

			signal.addEventListener("abort", () => controller.abort(), {
				once: true,
			});
		}

		return controller.signal;
	}
}
