/**
 * Model catalog browsing and pinning.
 *
 * Two distinct populations, easy to confuse:
 *   - the *catalog* (`GET /providers/item/:id/models`) is fetched live from
 *     OpenRouter and has ~337 entries keyed by slug ("google/gemini-3.6-flash");
 *   - the *pinned* ModelVariants (`GET /models`) are rows in the local DB, keyed
 *     by numeric id, and only these can be attached to a pipeline Step.
 *
 * A sweep needs pinned variants, so `ensurePinned` bridges the two.
 */

import type { Client } from "./client";
import { PipeSmithError } from "./client";

export interface CatalogEntry {
	id: string;
	name?: string;
	context_length?: number;
	architecture?: {
		input_modalities?: string[];
		output_modalities?: string[];
	};
	supported_parameters?: string[];
	pricing?: Record<string, string>;
}

export interface PinnedVariant {
	variantId: number;
	/** `Model.id` - the abstract model identity. Distinct from `variantId`
	 *  (`ModelVariant.id`); Step stores both and they are not interchangeable. */
	modelId: number;
	modelName: string;
	inputModalities: string[];
	supportsImages: boolean;
	supportsStructuredOutputs: boolean;
	maxModelLen: number;
	isFree: boolean;
}

export interface ModelCandidate {
	id: string;
	name: string;
	contextLength: number;
	supportsImages: boolean;
	/**
	 * Whether the provider advertises strict `json_schema` support. Models
	 * without it fall back to prompt-only JSON, which is a different task -
	 * mixing the two silently turns the eval into a measurement of
	 * structured-output support rather than extraction quality.
	 */
	supportsStructuredOutputs: boolean;
	/** USD per 1M prompt / completion tokens, for human-readable comparison. */
	promptPerMTok: number;
	completionPerMTok: number;
	imageCost: number;
	isFree: boolean;
}

/** Matches admin-fe's decimalToMNanoDollars so stored costs agree with the UI. */
export const decimalToNanos = (decimal: string | number | undefined): number => {
	if (!decimal) return 0;
	const num = typeof decimal === "string" ? parseFloat(decimal) : decimal;
	return Number.isFinite(num) ? Math.round(num * 1_000_000_000) : 0;
};

/**
 * OpenRouter uses "-1" as a sentinel for "price varies" on router pseudo-models
 * (openrouter/auto and friends), which sorts them to the top of a
 * cheapest-first list and would silently win any cost comparison. Treat
 * negative pricing as unknown rather than free.
 */
const perMTok = (decimal: string | undefined): number => {
	if (!decimal) return 0;
	const value = parseFloat(decimal);
	if (!Number.isFinite(value) || value < 0) return Number.NaN;
	return value * 1_000_000;
};

/** A pseudo-model whose cost cannot be known ahead of the run is not a
 *  comparable eval candidate. */
const hasKnownPricing = (candidate: ModelCandidate) =>
	Number.isFinite(candidate.promptPerMTok) &&
	Number.isFinite(candidate.completionPerMTok);

export async function fetchCatalog(
	client: Client,
	providerId: number,
): Promise<CatalogEntry[]> {
	const raw = await client.get<CatalogEntry[]>(
		`/providers/item/${providerId}/models`,
	);
	return Array.isArray(raw) ? raw : [];
}

export interface CandidateFilter {
	/** Only models that accept image input. Posters are images, so this is on
	 *  by default - a text-only model cannot attempt the task at all. */
	imagesOnly?: boolean;
	requireStructuredOutputs?: boolean;
	/** Upper bound on USD per 1M prompt tokens. */
	maxPromptPerMTok?: number;
	/** Substring match on the model slug, e.g. "gemini" or "qwen". */
	match?: string;
	limit?: number;
}

export function toCandidate(entry: CatalogEntry): ModelCandidate {
	const modalities = entry.architecture?.input_modalities ?? [];
	const params = entry.supported_parameters ?? [];
	const promptPerMTok = perMTok(entry.pricing?.["prompt"]);
	const completionPerMTok = perMTok(entry.pricing?.["completion"]);
	return {
		id: entry.id,
		name: entry.name ?? entry.id,
		contextLength: entry.context_length ?? 0,
		supportsImages: modalities.includes("image"),
		supportsStructuredOutputs: params.includes("structured_outputs"),
		promptPerMTok,
		completionPerMTok,
		imageCost: parseFloat(entry.pricing?.["image"] ?? "0"),
		isFree: promptPerMTok === 0 && completionPerMTok === 0,
	};
}

export async function listCandidates(
	client: Client,
	providerId: number,
	filter: CandidateFilter = {},
): Promise<ModelCandidate[]> {
	const {
		imagesOnly = true,
		requireStructuredOutputs = false,
		maxPromptPerMTok,
		match,
		limit,
	} = filter;

	let candidates = (await fetchCatalog(client, providerId))
		.map(toCandidate)
		.filter(hasKnownPricing);

	if (imagesOnly) candidates = candidates.filter((c) => c.supportsImages);
	if (requireStructuredOutputs)
		candidates = candidates.filter((c) => c.supportsStructuredOutputs);
	if (maxPromptPerMTok !== undefined)
		candidates = candidates.filter((c) => c.promptPerMTok <= maxPromptPerMTok);
	if (match) {
		const needle = match.toLowerCase();
		candidates = candidates.filter((c) =>
			c.id.toLowerCase().includes(needle),
		);
	}

	candidates.sort((a, b) => a.promptPerMTok - b.promptPerMTok || a.id.localeCompare(b.id));
	return limit ? candidates.slice(0, limit) : candidates;
}

interface RawModel {
	id: number;
	name: string;
	variants?: {
		id: number;
		maxModelLen: number;
		inputModalities?: string[];
		supportedParameters?: string[];
		isFree?: boolean;
		providerId: number;
	}[];
}

export async function listPinned(client: Client): Promise<PinnedVariant[]> {
	const raw = await client.get<RawModel[] | { items: RawModel[] }>("/models");
	const models = Array.isArray(raw) ? raw : (raw?.items ?? []);
	return models.flatMap((model) =>
		(model.variants ?? []).map((variant) => ({
			variantId: variant.id,
			modelId: model.id,
			modelName: model.name,
			inputModalities: variant.inputModalities ?? [],
			supportsImages: (variant.inputModalities ?? []).includes("image"),
			supportsStructuredOutputs: (variant.supportedParameters ?? []).includes(
				"structured_outputs",
			),
			maxModelLen: variant.maxModelLen,
			isFree: variant.isFree ?? false,
		})),
	);
}

export function buildPinBody(entry: CatalogEntry) {
	const pricing = entry.pricing ?? {};
	return {
		modelNameId: entry.id,
		maxModelLen: entry.context_length ?? 0,
		inputModalities: entry.architecture?.input_modalities ?? [],
		outputModalities: entry.architecture?.output_modalities ?? [],
		supportedParameters: entry.supported_parameters ?? [],
		costProfile: {
			prompt: decimalToNanos(pricing["prompt"]),
			completion: decimalToNanos(pricing["completion"]),
			request: decimalToNanos(pricing["request"]),
			image: decimalToNanos(pricing["image"]),
			audio: decimalToNanos(pricing["audio"]),
			webSearch: decimalToNanos(pricing["web_search"]),
			internalReasoning: decimalToNanos(pricing["internal_reasoning"]),
		},
		isFree: perMTok(pricing["prompt"]) === 0 && perMTok(pricing["completion"]) === 0,
	};
}

export interface PinResult {
	modelId: string;
	variantId: number | null;
	status: "pinned" | "already-pinned" | "not-in-catalog" | "failed";
	detail?: string;
}

/**
 * Idempotently ensure each slug is pinned. Safe to re-run: the backend rejects
 * duplicates with a plain Error ("Model already exists"), which is a success
 * case here, not a failure.
 */
export async function ensurePinned(
	client: Client,
	providerId: number,
	modelIds: string[],
): Promise<PinResult[]> {
	const catalog = await fetchCatalog(client, providerId);
	const byId = new Map(catalog.map((entry) => [entry.id, entry]));
	const results: PinResult[] = [];

	for (const modelId of modelIds) {
		const entry = byId.get(modelId);
		if (!entry) {
			results.push({
				modelId,
				variantId: null,
				status: "not-in-catalog",
				detail: "no such slug in the provider catalog",
			});
			continue;
		}
		try {
			await client.post(
				`/providers/item/${providerId}/models`,
				buildPinBody(entry),
			);
			results.push({ modelId, variantId: null, status: "pinned" });
		} catch (error) {
			const alreadyPinned =
				error instanceof PipeSmithError && /already exists/i.test(error.body);
			results.push({
				modelId,
				variantId: null,
				status: alreadyPinned ? "already-pinned" : "failed",
				detail: alreadyPinned
					? undefined
					: error instanceof Error
						? error.message
						: String(error),
			});
		}
	}

	// Resolve numeric variant ids once, after all pins have landed.
	const pinned = await listPinned(client);
	const variantByName = new Map(pinned.map((v) => [v.modelName, v.variantId]));
	for (const result of results) {
		result.variantId = variantByName.get(result.modelId) ?? null;
	}
	return results;
}
