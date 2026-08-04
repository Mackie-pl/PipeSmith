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
	expectedEvents: number | null;
	actualEvents: number;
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
	/** Mean |actual - expected| event count, across labeled examples. */
	eventCountError: number | null;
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
			expectedEvents: expected?.events?.length ?? null,
			actualEvents: 0,
			completeness: 0,
			accuracy: expected ? 0 : null,
			fieldHits,
			costUsd,
			totalTokens,
			errors: [...errors, "output was not parseable JSON"],
		};
	}

	const actualEvents = canonicalSortEvents(actual.events ?? []);
	const expectedEvents = expected ? canonicalSortEvents(expected.events ?? []) : null;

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
		costUsd,
		costPerPosterUsd: perExample.length === 0 ? 0 : costUsd / perExample.length,
		totalTokens: perExample.reduce((sum, e) => sum + e.totalTokens, 0),
		fieldAccuracy,
		perExample,
	};
}
