/**
 * Turn a finished Run into comparable numbers.
 *
 * Two metrics, deliberately kept apart because they cost different things:
 *
 *   completeness - what fraction of extractable fields the model actually
 *     filled. Needs no ground truth, so it is available the moment a sweep
 *     finishes, and is enough to eliminate obviously weak models.
 *
 *   accuracy - field-level agreement with hand-written ground truth. Only
 *     meaningful for examples that have been labeled.
 *
 * Both are computed here rather than read from `outputErrors`, because the
 * backend's validator reports errors, not scores, and a per-field breakdown is
 * what actually tells you *which* model to pick.
 */

import type { Client } from "./client";
import { canonicalSortEvents, UNSCORABLE_FIELDS, type Extraction, type ModelEvent } from "./schema";
import { expandRepeat } from "./series";

/** 1e9 nanos = 1 USD. Values arrive as strings - the backend patches
 *  BigInt.prototype.toJSON, so they are never JS numbers. */
export const nanosToUsd = (nanos: string | number | null | undefined): number =>
	nanos === null || nanos === undefined ? 0 : Number(nanos) / 1_000_000_000;

interface RawRunStep {
	id: number;
	exampleId: number;
	status: string;
	output?: unknown;
	outputValid?: boolean | null;
	outputErrors?: unknown[];
	generalErrors?: unknown[];
	duration?: number | null;
	step?: { handlerType?: string };
	llmData?: {
		promptTokens?: number | null;
		completionTokens?: number | null;
		totalTokens?: number | null;
		costNano?: string | null;
	} | null;
}

export interface RunDetails {
	id: number;
	status: string;
	totalCostNano?: string | null;
	runStep: RawRunStep[];
}

export async function fetchRunDetails(
	client: Client,
	runId: number,
): Promise<RunDetails> {
	const response = await client.get<{ item: RunDetails }>(
		`/experiments/runs/${runId}/details`,
	);
	return response.item;
}

/** Fields on an event that a poster can actually supply. */
const EVENT_FIELDS = [
	"title",
	"date_start",
	"date_end",
	"repeat",
	"time_start",
	"time_end",
	"venue",
	"town",
	"price",
	"age",
	"family_friendly",
	"tags",
	"registration",
	"sub_slots",
	"conditional",
	"container",
	"is_noise",
] as const;

const SCORED_FIELDS = EVENT_FIELDS.filter(
	(field) => !(UNSCORABLE_FIELDS as readonly string[]).includes(field),
);

/** "Filled" means the model committed to a value. null and "" are both the
 *  schema's way of saying "absent", so neither counts. */
function isFilled(value: unknown): boolean {
	if (value === null || value === undefined) return false;
	if (typeof value === "string") return value.trim().length > 0;
	if (Array.isArray(value)) return value.length > 0;
	if (typeof value === "object") {
		return Object.values(value as Record<string, unknown>).some(isFilled);
	}
	return true;
}

/**
 * null, undefined and "" all mean "absent" here, so they compare equal.
 *
 * Not a convenience: PipeSmith's `OutputSchema` cannot express a nullable type,
 * and the executor only attaches `response_format` when the step schema passes
 * its check - so the schema sent to models declares `date_end` etc. as plain
 * strings with every key required. A model in strict mode therefore *cannot*
 * emit null and will send "". Scoring that as a miss would measure the schema
 * dialect, not the model.
 *
 * Deliberately does NOT extend to 0 or false, which are real values.
 */
const isAbsent = (value: unknown) =>
	value === null || value === undefined || value === "";

/** Structural equality with key order ignored - JSON.stringify is not safe
 *  here because two equal objects can serialise differently. */
function deepEqual(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (isAbsent(a) && isAbsent(b)) return true;
	if (a === null || b === null || a === undefined || b === undefined) return false;
	if (typeof a !== typeof b) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	if (Array.isArray(a) && Array.isArray(b)) {
		return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
	}
	if (typeof a === "object") {
		const ao = a as Record<string, unknown>;
		const bo = b as Record<string, unknown>;
		const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
		return [...keys].every((key) => deepEqual(ao[key], bo[key]));
	}
	// Normalise the string/boolean split in family_friendly ("maybe" vs true).
	return String(a) === String(b);
}

const parseExtraction = (value: unknown): Extraction | null => {
	if (typeof value === "string") {
		try {
			return JSON.parse(value) as Extraction;
		} catch {
			return null;
		}
	}
	if (value && typeof value === "object") return value as Extraction;
	return null;
};

export interface ExampleScore {
	exampleId: number;
	parsed: boolean;
	/** Event counts AFTER `repeat` is expanded - the only counts comparable
	 *  across models, since compressing is optional. */
	expectedEvents: number | null;
	actualEvents: number;
	/** Events as the model actually wrote them, before expansion. Lower than
	 *  `actualEvents` means it used `repeat`; that is a token-cost fact, not a
	 *  quality one, so it is reported rather than scored. */
	emittedEvents: number;
	/** Filled fields / scorable fields, across all extracted events. */
	completeness: number;
	/** Matching fields / compared fields. null when unlabeled. */
	accuracy: number | null;
	fieldHits: Record<string, { compared: number; matched: number }>;
	costUsd: number;
	totalTokens: number;
	errors: string[];
}

export interface ModelScore {
	runId: number;
	status: string;
	examples: number;
	parsedOk: number;
	/** Mean completeness across examples that parsed. */
	completeness: number;
	/** Mean accuracy across labeled examples, or null when none are labeled. */
	accuracy: number | null;
	/** Mean |actual - expected| event count, across labeled examples. Both sides
	 *  expanded, so compressing a calendar is neither rewarded nor punished. */
	eventCountError: number | null;
	/** Events the models wrote vs events after expansion, summed. Below 1:1 means
	 *  `repeat` was used - a cost saving to read next to `costPerPosterUsd`, not
	 *  a quality signal. */
	emittedEvents: number;
	expandedEvents: number;
	costUsd: number;
	costPerPosterUsd: number;
	totalTokens: number;
	/** Per-field accuracy, so you can see *what* a cheap model gets wrong. */
	fieldAccuracy: Record<string, number>;
	perExample: ExampleScore[];
}

function scoreExample(
	exampleId: number,
	actualRaw: unknown,
	expected: Extraction | null,
	costUsd: number,
	totalTokens: number,
	errors: string[],
): ExampleScore {
	const actual = parseExtraction(actualRaw);
	const fieldHits: Record<string, { compared: number; matched: number }> = {};

	if (!actual) {
		return {
			exampleId,
			parsed: false,
			expectedEvents: expected ? expandRepeat(expected.events ?? []).length : null,
			actualEvents: 0,
			emittedEvents: 0,
			completeness: 0,
			accuracy: expected ? 0 : null,
			fieldHits,
			costUsd,
			totalTokens,
			errors: [...errors, "output was not parseable JSON"],
		};
	}

	/**
	 * Expand before sorting, and before anything is counted.
	 *
	 * `repeat` is compression on the wire only - upstream expands it the moment
	 * extraction returns, so one weekly activity is the same extraction whether
	 * the model emitted 29 dated events or one event with a rhythm. Comparing the
	 * emitted form would grade that choice as accuracy: a model that compresses
	 * against a written-out label (or the reverse) would score near zero with
	 * nothing wrong in its data. Ground truth is stored compressed for
	 * reviewability; both sides are expanded here so neither representation wins.
	 */
	const emitted = actual.events ?? [];
	const actualEvents = canonicalSortEvents(expandRepeat(emitted));
	const expectedEvents = expected
		? canonicalSortEvents(expandRepeat(expected.events ?? []))
		: null;

	// completeness: filled fields over all fields the model could have filled
	let filled = 0;
	let fillable = 0;
	for (const event of actualEvents) {
		for (const field of SCORED_FIELDS) {
			fillable += 1;
			if (isFilled((event as ModelEvent)[field])) filled += 1;
		}
	}

	// accuracy: pairwise over the canonical ordering, up to the shorter list.
	// Events the model missed (or invented) are penalised via eventCountError
	// rather than being silently skipped here.
	let compared = 0;
	let matched = 0;
	if (expectedEvents) {
		const pairs = Math.min(actualEvents.length, expectedEvents.length);
		for (let i = 0; i < pairs; i += 1) {
			for (const field of SCORED_FIELDS) {
				const hit = fieldHits[field] ?? { compared: 0, matched: 0 };
				hit.compared += 1;
				compared += 1;
				if (deepEqual(actualEvents[i]?.[field], expectedEvents[i]?.[field])) {
					hit.matched += 1;
					matched += 1;
				}
				fieldHits[field] = hit;
			}
		}
		// Unmatched events count as fully wrong, so a model that finds 1 of 5
		// events cannot score 100%.
		const missing = Math.abs(actualEvents.length - expectedEvents.length);
		compared += missing * SCORED_FIELDS.length;
	}

	return {
		exampleId,
		parsed: true,
		expectedEvents: expectedEvents?.length ?? null,
		actualEvents: actualEvents.length,
		emittedEvents: emitted.length,
		completeness: fillable === 0 ? 0 : filled / fillable,
		accuracy: expectedEvents ? (compared === 0 ? 0 : matched / compared) : null,
		fieldHits,
		costUsd,
		totalTokens,
		errors,
	};
}

const mean = (values: number[]) =>
	values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

/**
 * A score in the shape `PUT /experiments/runs/:id/metrics` stores.
 *
 * The platform runs pipelines and bills them; it has no way to compute quality,
 * because "equal" is a property of the dataset (this one has to expand
 * recurrence rules on both sides first). So the score travels back to the run it
 * describes, and the comparison view reads cost from the platform and quality
 * from here. Everything under `metrics` is a plain number so the chart can offer
 * any of them as an axis without knowing what they mean.
 */
export interface PublishableMetrics {
	metrics: Record<string, number>;
	/** Per-field agreement, for the weakest-fields breakdown. */
	fields: Record<string, number>;
	scorer: string;
	scoredAt: string;
}

export const toPublishableMetrics = (score: ModelScore): PublishableMetrics => ({
	metrics: {
		// null accuracy (nothing labeled) is omitted rather than sent as 0: an
		// unscored run must not plot as a perfectly bad one.
		...(score.accuracy === null ? {} : { accuracy: score.accuracy }),
		...(score.eventCountError === null
			? {}
			: { eventCountError: score.eventCountError }),
		completeness: score.completeness,
		costUsd: score.costUsd,
		costPerPosterUsd: score.costPerPosterUsd,
		parsedShare: score.examples === 0 ? 0 : score.parsedOk / score.examples,
		emittedEvents: score.emittedEvents,
		expandedEvents: score.expandedEvents,
		totalTokens: score.totalTokens,
	},
	fields: score.fieldAccuracy,
	scorer: "poster-eval",
	scoredAt: new Date().toISOString(),
});

export interface RunSummary {
	runId: number;
	status: string;
	modelName: string | null;
	/** Whether a score has already been published onto this run. */
	scored: boolean;
}

const TERMINAL_RUN_STATES = new Set(["COMPLETED", "FAILED", "CANCELED"]);

/**
 * Runs of a scenario, with whether they already carry a score.
 *
 * The list the watcher works from: a run that has finished but carries no
 * metrics is one nobody has judged yet, which is exactly the gap between "the
 * platform ran it" and "it can appear on the chart".
 */
export async function listRuns(
	client: Client,
	scenarioId: number,
): Promise<RunSummary[]> {
	const response = await client.get<{
		runs?: {
			id: number;
			status: string;
			modelName?: string | null;
			metrics?: unknown;
		}[];
	}>(`/experiments/scored?scenarioId=${scenarioId}`);
	return (response?.runs ?? []).map((run) => ({
		runId: run.id,
		status: run.status,
		modelName: run.modelName ?? null,
		scored: run.metrics !== null && run.metrics !== undefined,
	}));
}

/** Finished runs nobody has scored yet — what `watch` picks up each tick. */
export const unscoredFinishedRuns = (runs: RunSummary[]): RunSummary[] =>
	runs.filter((run) => !run.scored && TERMINAL_RUN_STATES.has(run.status));

/**
 * Write a score back onto its run — or clear it, when there is no measurement
 * to report.
 *
 * A run where nothing parsed is not a model scoring zero, it is a model that
 * was never measured: a hung provider, a 429, a run still in flight. Publishing
 * 0% for those puts a point at the bottom of the chart with a model's name
 * under it, which is a claim about the model that the data does not support.
 * Cleared instead, so it shows up in the comparison view's unscored list with its
 * status visible.
 *
 * Returns what it did, so the CLI can say so.
 */
export async function publishRunMetrics(
	client: Client,
	runId: number,
	score: ModelScore,
): Promise<"published" | "cleared"> {
	if (score.parsedOk === 0) {
		await client.del(`/experiments/runs/${runId}/metrics`);
		return "cleared";
	}
	await client.put(`/experiments/runs/${runId}/metrics`, toPublishableMetrics(score));
	return "published";
}

export async function scoreRun(
	client: Client,
	runId: number,
	scenarioId: number,
): Promise<ModelScore> {
	const details = await fetchRunDetails(client, runId);

	const rawExamples = await client.get<{ items?: { id: number; expectedOutput?: unknown }[] }>(
		`/examples/items?scenarioId=${scenarioId}`,
	);
	const expectedById = new Map(
		(Array.isArray(rawExamples) ? rawExamples : (rawExamples?.items ?? [])).map(
			(example) => [example.id, parseExtraction(example.expectedOutput)],
		),
	);

	// The EXIT step carries the final validated result; LLM steps carry cost.
	const exitSteps = details.runStep.filter((s) => s.step?.handlerType === "EXIT");
	const costByExample = new Map<number, { usd: number; tokens: number }>();
	for (const step of details.runStep) {
		if (!step.llmData) continue;
		const current = costByExample.get(step.exampleId) ?? { usd: 0, tokens: 0 };
		current.usd += nanosToUsd(step.llmData.costNano);
		current.tokens += step.llmData.totalTokens ?? 0;
		costByExample.set(step.exampleId, current);
	}

	const perExample = exitSteps.map((step) => {
		const cost = costByExample.get(step.exampleId) ?? { usd: 0, tokens: 0 };
		const errors = [
			...(step.generalErrors ?? []).map((e) =>
				typeof e === "object" && e && "message" in e
					? String((e as { message: unknown }).message)
					: JSON.stringify(e),
			),
			...(step.status === "FAILED" ? ["step FAILED"] : []),
		];
		return scoreExample(
			step.exampleId,
			step.output,
			expectedById.get(step.exampleId) ?? null,
			cost.usd,
			cost.tokens,
			errors,
		);
	});

	const parsedOk = perExample.filter((e) => e.parsed);
	const labeled = perExample.filter((e) => e.accuracy !== null);

	const fieldAccuracy: Record<string, number> = {};
	for (const field of SCORED_FIELDS) {
		let compared = 0;
		let matched = 0;
		for (const example of perExample) {
			compared += example.fieldHits[field]?.compared ?? 0;
			matched += example.fieldHits[field]?.matched ?? 0;
		}
		if (compared > 0) fieldAccuracy[field] = matched / compared;
	}

	const costUsd = perExample.reduce((sum, e) => sum + e.costUsd, 0);

	return {
		runId,
		status: details.status,
		examples: perExample.length,
		parsedOk: parsedOk.length,
		completeness: mean(parsedOk.map((e) => e.completeness)),
		accuracy: labeled.length === 0 ? null : mean(labeled.map((e) => e.accuracy!)),
		eventCountError:
			labeled.length === 0
				? null
				: mean(
						labeled.map((e) => Math.abs(e.actualEvents - (e.expectedEvents ?? 0))),
					),
		emittedEvents: perExample.reduce((sum, e) => sum + e.emittedEvents, 0),
		expandedEvents: perExample.reduce((sum, e) => sum + e.actualEvents, 0),
		costUsd,
		costPerPosterUsd: perExample.length === 0 ? 0 : costUsd / perExample.length,
		totalTokens: perExample.reduce((sum, e) => sum + e.totalTokens, 0),
		fieldAccuracy,
		perExample,
	};
}
