import { $Enums, CostProfile, HandlerType, RunStatus } from "@prisma/index";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/index";

import { GeneralError, ValidateError } from "./error.types";
import { OutputSchema } from "@be/types/output-schema";

/**
 * Context passed to all handlers during execution
 */
export interface ExecutionContext {
	runId: number;
	runStepId: number;
	experimentId: number;
	exampleId: number;
	stepId: number;
	cancellationToken: AbortController;
}

/**
 * Input data structure for handlers
 */
export interface HandlerInput {
	/** Raw input data for this step */
	data: any;
	/** Outputs from dependency steps, keyed by step ID */
	dependencies: Record<number, any>;
	/** Example data from the scenario */
	example: {
		id: number;
		inputData: any;
		expectedOutput?: any;
		metadata?: any;
		files: {
			id: number;
			filename: string;
			storageKey: string | null;
			sourceUrl: string | null;
			mimeType: string | null;
		}[];
	};
	/** Step configuration */
	step: {
		id: number;
		name: string | null;
		handlerType: HandlerType;
		handlerConfig: any;
		inputSchema?: OutputSchema | null;
		inputSchemaType?: $Enums.InputOutputType;
		outputSchema: OutputSchema | null;
		outputSchemaType?: $Enums.InputOutputType;
		modelId: number | null;
		modelVariantId: number | null;
	};
	/** Provider and model information if applicable */
	model?: {
		id: number;
		name: string;
		maxModelLen?: number;
		variant: {
			id: number;
			providerId: number;
			/** e.g. ["text", "image", "file"] - only meaningful when set */
			inputModalities?: string[];
			inputModalitiesSet?: boolean;
			provider: {
				id: number;
				name: string;
				baseUrl: string | null;
				apiPathPrefix?: string | null;
				isOpenAICompatible: boolean;
				keys: {
					id: number;
				}[];
			};
		};
		costProfile?: CostProfile;
	};
}

/**
 * Output from handler execution
 */
export interface HandlerResult {
	/** The main output data */
	handlerType: HandlerType;
	data: any;
	/** Optional generated assets */
	assets?: {
		filename: string;
		content: Buffer | string;
		mimeType: string;
		metadata?: any;
	}[];
	/** Execution metrics */
	metrics: {
		/** Duration in milliseconds */
		duration: number;
		/** Token usage for LLM handlers */
		tokens?: {
			prompt: number;
			completion: number;
			total: number;
		};
		/** Cost in nano-dollars */
		costNano?: bigint;
		/** Handler-specific metrics */
		custom?: Record<string, any>;
	};
	/** LLM request */
	custom?: {
		llmRequest?: SerializableChatCompletionParams;
	};
	/** Optional logs or debug information */
	logs?: string[];
	/** Success status */
	success: boolean;
	generalErrors?: GeneralError[];

	/** Error message if failed */
	outputValid?: boolean;
	outputErrors?: ValidateError[];

	inputValid?: boolean;
	inputErrors?: ValidateError[];
}

export interface ValidateResult {
	valid: boolean;
	errors?: ValidateError[];
}

/**
 * Base interface for all step handlers
 */
export interface StepHandler {
	readonly handlerType: HandlerType;

	/**
	 * Execute the step with given input and context
	 */
	execute(
		input: HandlerInput,
		context: ExecutionContext,
	): Promise<HandlerResult>;

	/**
	 * Validate handler configuration
	 */
	validateConfig(config: any): ValidateResult;

	/**
	 * Get default configuration for this handler type
	 */
	getDefaultConfig(): any;
}

/**
 * Execution layer represents steps that can run in parallel
 */
export interface ExecutionLayer {
	layer: number;
	steps: {
		stepId: number;
		exampleId: number;
		runStepId: number;
		dependencies: number[];
	}[];
}

/**
 * Run execution plan with topologically sorted layers
 */
export interface ExecutionPlan {
	runId: number;
	experimentId: number;
	layers: ExecutionLayer[];
	totalSteps: number;
	examples: {
		id: number;
		inputData: any;
		expectedOutput?: any;
		metadata?: any;
	}[];
}

/**
 * Provider rate limiting configuration
 */
export interface RateLimitConfig {
	providerId: number;
	maxConcurrency: number;
	requestsPerSecond: number;
	tokenBucket: {
		capacity: number;
		refillRate: number;
		current: number;
		lastRefill: number;
	};
}

/**
 * Execution statistics for monitoring
 */
export interface ExecutionStats {
	totalExamples: number;
	executionFailedExamples: number;
	executionSucceededExamples: number;
	groundTruthMismatchExamples: number;
	outputValidationFailedExamples: number;
	runId: number;
	status: RunStatus;
	startedAt: Date;
	endedAt?: Date;
	duration?: number;
	totalSteps: number;
	completedSteps: number;
	failedSteps: number;
	pendingSteps: number;
	runningSteps: number;
	totalCostNano: bigint;
	totalTokens: number;
}

interface ResponseFormat {
	type: "json_object";
	json_schema: {
		name: string;
		strict: true;
		/** Plain JSON Schema, not our dialect - see `toJsonSchema`. */
		schema: Record<string, unknown>;
	};
}

export type SerializableChatCompletionParams =
	ChatCompletionCreateParamsNonStreaming & Record<string, unknown>;
