/**
 * Public surface of the poster-eval core.
 *
 * Everything exported here takes plain arguments and returns plain
 * JSON-serialisable values, throws typed errors, and never writes to stdout.
 * That is the whole discipline that makes an MCP server a thin wrapper rather
 * than a rewrite: `cli.ts` is one consumer, `mcp.ts` would be another, and
 * neither owns any logic.
 *
 * Adding a function here? Keep it printing-free and side-effect-explicit.
 */

export {
	createClient,
	redactSecrets,
	PipeSmithError,
	PipeSmithUnreachableError,
	REPO_ROOT,
	DEFAULT_BASE_URL,
	type Client,
	type ClientOptions,
} from "./client";

export {
	SCHEMA_VERSION,
	buildEventSchema,
	buildExtractionSchema,
	buildDateNote,
	toWireSchema,
	canonicalize,
	canonicalSortEvents,
	SORT_INSTRUCTION,
	SERIES_INSTRUCTION,
	UNSCORABLE_FIELDS,
	type Extraction,
	type ModelEvent,
} from "./schema";

export {
	expandRepeat,
	compressSeries,
	parseRepeat,
	formatRepeat,
	occurrences,
	MAX_OCCURRENCES,
	MIN_SERIES,
	type Repeat,
} from "./series";

export {
	fetchCatalog,
	listCandidates,
	listPinned,
	ensurePinned,
	buildPinBody,
	decimalToNanos,
	toCandidate,
	type CatalogEntry,
	type CandidateFilter,
	type ModelCandidate,
	type PinnedVariant,
	type PinResult,
} from "./models";

export {
	ensureScenario,
	setScenarioSchema,
	listExamples,
	listUnlabeled,
	uploadPosters,
	setLabel,
	posterPath,
	type ExampleSummary,
	type ScenarioRef,
	type UploadResult,
} from "./dataset";

export {
	ensurePipeline,
	retargetModel,
	getSteps,
	putSteps,
	buildLLMHandlerConfig,
	buildSystemPrompt,
	PROMPT_TEMPLATE,
	type LLMStepOptions,
	type PipelineRef,
	type StepRecord,
} from "./pipeline";

export {
	sweepModels,
	waitForRuns,
	getRunStats,
	type SweepTarget,
	type SweepRun,
	type SweepOptions,
	type RunStats,
	type WaitOptions,
} from "./sweep";

export {
	scoreRun,
	fetchRunDetails,
	publishRunMetrics,
	toPublishableMetrics,
	listRuns,
	unscoredFinishedRuns,
	nanosToUsd,
	type RunSummary,
	type ModelScore,
	type ExampleScore,
	type PublishableMetrics,
	type RunDetails,
} from "./score";

/** Defaults for this particular eval. Overridable via env so the same core
 *  serves a second dataset without edits. */
export const DEFAULTS = {
	scenarioName: process.env["POSTER_EVAL_SCENARIO"] ?? "plakaty eventy pl",
	pipelineName: process.env["POSTER_EVAL_PIPELINE"] ?? "poster-extract",
	posterDir:
		process.env["POSTER_EVAL_DIR"] ??
		new URL("../../event-posters", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
	/**
	 * Pinned so ground truth does not decay as the calendar advances.
	 *
	 * Must sit *before* the events on the posters. The prompt inherits
	 * production's "pomiń wydarzenia zakończone przed dzisiejszą datą", so a
	 * reference date after them makes the empty array the correct answer for
	 * every poster - the eval would then score date filtering, not extraction.
	 * This set is June-July 2026, hence early June.
	 */
	referenceDate: process.env["POSTER_EVAL_REFERENCE_DATE"] ?? "2026-06-01",
	providerId: Number(process.env["POSTER_EVAL_PROVIDER_ID"] ?? 1),
	/**
	 * Schema installed on BOTH the scenario and the LLM step.
	 *
	 * It must satisfy the backend's `OutputSchema`, because the LLM executor
	 * only attaches `response_format` when the step's outputSchema passes
	 * `Value.Check(OutputSchema, ...)` - and skips it silently otherwise. A
	 * TypeBox wire schema with `anyOf` fails that check, so using one here means
	 * every model runs freeform while the config claims strict json_schema.
	 */
	schemaPath: new URL("../labels/scenario-output-schema.wrapped.json", import.meta.url)
		.pathname.replace(/^\/([A-Za-z]:)/, "$1"),
} as const;
