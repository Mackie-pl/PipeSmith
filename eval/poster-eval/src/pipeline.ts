/**
 * Pipeline construction and per-model retargeting.
 *
 * The extraction graph is ENTRY -> LLM -> EXIT. `POST /pipelines` creates the
 * ENTRY and EXIT steps itself, so only the LLM step is built here.
 *
 * Retargeting to a different model is what makes a sweep possible:
 * `Experiment.paramOverrides` exists in the schema but is never read at
 * execution time, so the model is fixed by the Step inside a PipelineVersion
 * snapshot. Swapping `modelVariantId` and re-PUTting the steps mints a new
 * version, and each Experiment then points at its own snapshot - which is what
 * keeps results correctly attributed per model.
 */

import type { Client } from "./client";
import { SERIES_INSTRUCTION, SORT_INSTRUCTION } from "./schema";

export interface StepRecord {
	id: number;
	name?: string | null;
	handlerType: string;
	modelId?: number | null;
	modelVariantId?: number | null;
	handlerConfig?: Record<string, unknown>;
	outputSchema?: unknown;
	inputSchema?: unknown;
	layout?: unknown;
	dependsOn?: { id: number }[];
}

export interface PipelineRef {
	id: number;
	name: string;
	created: boolean;
}

export const buildSystemPrompt = (referenceDate: string) =>
	[
		"Jesteś ekstraktorem danych o wydarzeniach z plakatów i afiszy.",
		`Przyjmij, że dzisiaj jest ${referenceDate}.`,
		"Zwróć wyłącznie JSON zgodny ze schematem - bez komentarzy i bez bloków kodu.",
		"Jeden plakat może zawierać wiele wydarzeń (np. kalendarz imprez) - wypisz każde osobno.",
		SERIES_INSTRUCTION,
		SORT_INSTRUCTION,
		'Gdy pole jest nieznane: użyj null tam, gdzie schemat dopuszcza null, oraz "" w polach tekstowych.',
		"Nie zgaduj source_url - zostaw wartość przekazaną na wejściu albo pusty string.",
	].join(" ");

export const PROMPT_TEMPLATE =
	"Wyodrębnij wszystkie wydarzenia z załączonego plakatu.\n" +
	"Kontekst wejściowy (JSON):\n{{input}}";

export interface LLMStepOptions {
	referenceDate: string;
	outputSchema: unknown;
	modelVariantId?: number | null;
	modelId?: number | null;
	temperature?: number;
	maxTokens?: number;
	/** "node-output-schema" asks the provider for strict json_schema; models
	 *  without `structured_outputs` support need "json-object" instead. */
	schemaType?: "node-output-schema" | "separate-json-schema" | "json-object";
}

export function buildLLMHandlerConfig(options: LLMStepOptions) {
	return {
		systemPrompt: buildSystemPrompt(options.referenceDate),
		promptTemplate: PROMPT_TEMPLATE,
		// Zero temperature: an eval comparing models should not also be
		// measuring sampling noise.
		temperature: options.temperature ?? 0,
		/**
		 * 32k, and the number is measured rather than chosen.
		 *
		 * The 72-event beach calendar is the whole reason: at 8000
		 * `gemini-2.5-flash-lite` was cut off mid-string (run #2, "Unterminated
		 * string"), at 16000 it still died on the same poster ("Property name
		 * must be a string literal" - truncation again, wearing a different
		 * message), and at 32000 the identical model went from 5/6 posters to
		 * 6/6, accuracy 30.6% -> 39.6%, and mean event-count error 14.3 -> 2.3.
		 *
		 * None of that was a model getting better; it was the harness getting out
		 * of the way. A cap that only bites on the densest poster measures the
		 * cap - and since output tokens are billed as generated, the headroom
		 * costs nothing on the other five.
		 */
		maxTokens: options.maxTokens ?? 32000,
		schemaType: options.schemaType ?? "node-output-schema",
		attachFiles: "images" as const,
		imageDetail: "high" as const,
	};
}

export async function getSteps(
	client: Client,
	pipelineId: number,
): Promise<StepRecord[]> {
	// The route wraps in `data`; other list routes in this API use `items` or a
	// bare array, so accept all three rather than depending on which one.
	const raw = await client.get<
		StepRecord[] | { data?: StepRecord[]; items?: StepRecord[]; steps?: StepRecord[] }
	>(`/pipelines/${pipelineId}/steps`);
	if (Array.isArray(raw)) return raw;
	return raw?.data ?? raw?.steps ?? raw?.items ?? [];
}

/** Send the full graph back. `updateSteps` deletes any step absent from the
 *  array, so partial updates silently destroy the pipeline. */
export async function putSteps(
	client: Client,
	pipelineId: number,
	steps: unknown[],
	versionType: "major" | "minor" | "patch" = "minor",
): Promise<{ versionId: number; version: string }> {
	const response = await client.put<{
		version?: { id: number; version: string };
	}>(`/pipelines/${pipelineId}/steps`, { steps, versionType, errors: [], warnings: [] });
	const version = response?.version;
	if (!version || typeof version.id !== "number") {
		throw new Error(
			`updateSteps returned no version: ${JSON.stringify(response).slice(0, 300)}`,
		);
	}
	return { versionId: version.id, version: version.version };
}

/**
 * Model assignment travels as Prisma-style relation connects, not raw ids:
 * `StepInputCreate`/`StepInputUpdate` set `additionalProperties: false` and
 * expose no `modelId` key, so a raw id is a 422. The service maps
 * `model.connect.id` -> `modelId` on both the create and update branches.
 *
 * Omitted entirely when absent - sending `undefined` leaves the existing value
 * untouched, which is what ENTRY/EXIT steps want.
 */
const modelConnect = (modelId?: number | null, modelVariantId?: number | null) => ({
	...(modelId ? { model: { connect: { id: modelId } } } : {}),
	...(modelVariantId ? { modelVariant: { connect: { id: modelVariantId } } } : {}),
});

/**
 * The schema ENTRY and EXIT carry when they have none of their own.
 *
 * NOT cosmetic, and `{}` will not do. Execution reads the PipelineVersion
 * snapshot through `stepsSnapshotParser`, which runs
 * `Value.Check(StepCleared, step)` and **silently drops** every step that fails
 * - and `StepCleared` types `outputSchema` as `OutputSchema`, which `null` and
 * `{}` both fail (every branch of that union requires `type`). ENTRY and EXIT
 * are created by the backend with no schema, so both vanish from the plan, the
 * LLM step is left depending on a step that is no longer there, and Kahn's
 * algorithm reports the shortfall as `Circular dependency detected in pipeline`
 * - on a graph that is a straight line. Cost: one failed sweep and an hour, for
 * a message that names neither the real step nor the real problem.
 *
 * `{type: "object"}` passes the check and validates nothing: `properties` is
 * optional and `additionalProperties` is not false, so ENTRY's
 * `{inputData, files, metadata, exampleId}` envelope goes through untouched.
 */
const PASSTHROUGH_SCHEMA = { type: "object" } as const;

/** Re-send an existing step unchanged, preserving its dependency edges. */
const asExistingStep = (step: StepRecord) => ({
	id: step.id,
	name: step.name ?? undefined,
	handlerType: step.handlerType,
	inputSchema: step.inputSchema ?? {},
	outputSchema: step.outputSchema ?? PASSTHROUGH_SCHEMA,
	handlerConfig: step.handlerConfig ?? {},
	layout: step.layout ?? undefined,
	...modelConnect(step.modelId, step.modelVariantId),
	dependsOnInput: (step.dependsOn ?? []).map((dep) => dep.id),
});

/**
 * Create the pipeline if absent and ensure it has exactly one LLM step wired
 * ENTRY -> LLM -> EXIT. Idempotent.
 */
export async function ensurePipeline(
	client: Client,
	name: string,
	scenarioId: number,
	options: LLMStepOptions,
): Promise<PipelineRef & { llmStepId: number; versionId: number }> {
	const all = await client.get<{ id: number; name: string }[] | { items: { id: number; name: string }[] }>(
		"/pipelines",
	);
	const list = Array.isArray(all) ? all : (all?.items ?? []);
	let pipeline = list.find((p) => p.name === name);
	let created = false;

	if (!pipeline) {
		const response = await client.post<{ pipeline?: { id: number } }>("/pipelines", {
			name,
			scenario: { connect: { id: scenarioId } },
		});
		const id = response?.pipeline?.id;
		if (typeof id !== "number") {
			throw new Error(`Pipeline create returned no id: ${JSON.stringify(response)}`);
		}
		pipeline = { id, name };
		created = true;
	}

	const steps = await getSteps(client, pipeline.id);
	const entry = steps.find((s) => s.handlerType === "ENTRY");
	const exit = steps.find((s) => s.handlerType === "EXIT");
	if (!entry || !exit) {
		throw new Error(
			`Pipeline ${pipeline.id} is missing ENTRY/EXIT steps; delete it and re-run.`,
		);
	}
	const existingLLM = steps.find((s) => s.handlerType === "LLM");

	const llmStep = existingLLM
		? {
				...asExistingStep(existingLLM),
				outputSchema: options.outputSchema,
				handlerConfig: buildLLMHandlerConfig(options),
				...modelConnect(options.modelId, options.modelVariantId),
				dependsOnInput: [entry.id],
			}
		: {
				nodeId: "llm-extract",
				name: "Extract events",
				handlerType: "LLM",
				// New steps go through StepInputCreate, which requires the
				// pipeline relation; existing steps are keyed by `id` instead.
				pipeline: { connect: { id: pipeline.id } },
				inputSchema: {},
				outputSchema: options.outputSchema,
				handlerConfig: buildLLMHandlerConfig(options),
				...modelConnect(options.modelId, options.modelVariantId),
				layout: { x: 350, y: 100 },
				dependsOnInput: [entry.id],
			};

	const payload = [
		asExistingStep(entry),
		llmStep,
		{
			...asExistingStep(exit),
			// EXIT compares output against the scenario schema and the
			// example's expectedOutput; that comparison is the score.
			handlerConfig: { validateAgainstScenario: true },
			dependsOnInput: existingLLM ? [existingLLM.id] : ["llm-extract"],
		},
	];

	const { versionId } = await putSteps(client, pipeline.id, payload);
	const refreshed = await getSteps(client, pipeline.id);
	const llmStepId = refreshed.find((s) => s.handlerType === "LLM")?.id;
	if (typeof llmStepId !== "number") {
		throw new Error("LLM step was not persisted");
	}

	return { id: pipeline.id, name, created, llmStepId, versionId };
}

/**
 * Point the pipeline's LLM step at a different model and mint a new version.
 * Returns the version id to run against.
 */
export async function retargetModel(
	client: Client,
	pipelineId: number,
	modelVariantId: number,
	modelId: number,
	schemaType: LLMStepOptions["schemaType"],
): Promise<{ versionId: number; version: string }> {
	const steps = await getSteps(client, pipelineId);
	const payload = steps.map((step) => {
		const base = asExistingStep(step);
		if (step.handlerType !== "LLM") return base;
		return {
			...base,
			...modelConnect(modelId, modelVariantId),
			handlerConfig: {
				...(step.handlerConfig ?? {}),
				schemaType: schemaType ?? "node-output-schema",
			},
		};
	});
	return putSteps(client, pipelineId, payload);
}
