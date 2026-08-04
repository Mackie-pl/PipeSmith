/**
 * Scenario + Example management: the dataset side of the eval.
 *
 * A Scenario owns the dataset and the expected-output schema; an Example is one
 * poster plus its ground-truth extraction. Posters are attached as Assets, which
 * the ENTRY handler forwards to the LLM handler as multimodal attachments.
 */

import { readdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { Client } from "./client";
import { canonicalize, type Extraction } from "./schema";

/** Mirrors ALLOWED_ASSET_MIME_TYPES on the backend for the image subset. */
const POSTER_EXTENSIONS = new Map([
	[".jpg", "image/jpeg"],
	[".jpeg", "image/jpeg"],
	[".png", "image/png"],
	[".webp", "image/webp"],
	[".gif", "image/gif"],
	[".pdf", "application/pdf"],
]);

export interface ExampleSummary {
	id: number;
	sourceFile: string;
	fileCount: number;
	labeled: boolean;
	eventCount: number | null;
}

interface RawExample {
	id: number;
	inputData?: unknown;
	expectedOutput?: unknown;
	files?: { id: number; filename?: string }[];
}

export interface ScenarioRef {
	id: number;
	name: string;
	created: boolean;
}

/**
 * Find a scenario by exact name, or create it. Idempotent.
 *
 * Deliberately does NOT touch `expectedOutputSchema` - callers that merely need
 * the scenario id must not be able to clobber it as a side effect. Use
 * `setScenarioSchema` explicitly. See the warning on that function for why this
 * matters more than it looks.
 */
export async function ensureScenario(
	client: Client,
	name: string,
): Promise<ScenarioRef> {
	const existing = await client.get<{ id: number; name: string }[]>("/scenarios");
	const match = (Array.isArray(existing) ? existing : []).find(
		(s) => s.name === name,
	);
	if (match) return { id: match.id, name, created: false };

	const created = await client.post<{ item?: { id: number }; id?: number }>(
		"/scenarios",
		{ name, expectedOutputType: "JSON" },
	);
	const id = created?.item?.id ?? created?.id;
	if (typeof id !== "number") {
		throw new Error(`Scenario create returned no id: ${JSON.stringify(created)}`);
	}
	return { id, name, created: true };
}

/**
 * Replace a scenario's output schema, then verify it survived.
 *
 * The verification is not paranoia. `GET /scenarios/item/:id` runs
 * `Value.Check(OutputSchema, ...)` and substitutes **null** when the stored
 * schema does not match, instead of erroring - so an incompatible schema writes
 * with a 200, echoes back in the PUT response, and then reads as null forever,
 * which presents in the UI as "the scenario is broken" with no clue why.
 *
 * `OutputSchema` (be/src/types/output-schema.ts) accepts only
 * number/integer/string/boolean/array/object plus `enum`, `description`, and
 * per-type keywords. It has NO support for `anyOf`, `const`, `type: "null"`, or
 * `additionalProperties` - so a TypeBox-derived wire schema with nullable unions
 * can never live in this field. Keep the scenario schema in the flat form and
 * let the LLM step's `outputSchema` carry the strict one.
 *
 * Note its numeric bounds are `min`/`max`, not JSON Schema's
 * `minimum`/`maximum`.
 */
export async function setScenarioSchema(
	client: Client,
	scenarioId: number,
	expectedOutputSchema: unknown,
): Promise<void> {
	await client.put(`/scenarios/item/${scenarioId}`, {
		expectedOutputSchema,
		expectedOutputType: "JSON",
	});

	const readBack = await client.get<{ item?: { expectedOutputSchema?: unknown } }>(
		`/scenarios/item/${scenarioId}`,
	);
	if (readBack?.item?.expectedOutputSchema == null) {
		throw new Error(
			`Scenario ${scenarioId} schema did not survive the round trip: it wrote ` +
				`successfully but reads back as null, which means it failed the ` +
				`backend's OutputSchema check. Most likely cause: anyOf / const / ` +
				`type:"null" / additionalProperties, none of which that validator ` +
				`supports. The scenario now has NO schema — restore one before using it.`,
		);
	}
}

/**
 * Input context is stored as a JSON *string*, not a JSON object.
 *
 * `exampleInputCharsCount` (db/helpers) only understands a bare string or a
 * single-key `{text}` object and throws "NOT IMPLEMENTED" for anything else, so
 * `POST /examples/item` 500s on a multi-key object despite the API advertising
 * `inputDataType: "JSON"`. The backend wraps a plain string into `{text}`
 * itself, so we hand it a serialised string and unwrap on read.
 */
export const encodeInputContext = (context: Record<string, string>): string =>
	JSON.stringify(context);

const decodeInputContext = (input: unknown): Record<string, unknown> => {
	const text =
		input && typeof input === "object" && "text" in input
			? (input as { text: unknown }).text
			: input;
	if (typeof text !== "string") return {};
	try {
		const parsed = JSON.parse(text);
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
};

const sourceFileOf = (example: RawExample): string => {
	const context = decodeInputContext(example.inputData);
	if (typeof context["source_file"] === "string") return context["source_file"];
	return example.files?.[0]?.filename ?? `example-${example.id}`;
};

export async function listExamples(
	client: Client,
	scenarioId: number,
): Promise<ExampleSummary[]> {
	const raw = await client.get<{ items?: RawExample[] } | RawExample[]>(
		`/examples/items?scenarioId=${scenarioId}`,
	);
	const items = Array.isArray(raw) ? raw : (raw?.items ?? []);
	return items.map((example) => {
		const expected = example.expectedOutput as Extraction | null | undefined;
		const events = expected && typeof expected === "object" ? expected.events : undefined;
		return {
			id: example.id,
			sourceFile: sourceFileOf(example),
			fileCount: example.files?.length ?? 0,
			labeled: expected !== null && expected !== undefined,
			eventCount: Array.isArray(events) ? events.length : null,
		};
	});
}

export const listUnlabeled = async (client: Client, scenarioId: number) =>
	(await listExamples(client, scenarioId)).filter((e) => !e.labeled);

export interface UploadResult {
	sourceFile: string;
	exampleId: number | null;
	status: "created" | "skipped-existing" | "failed";
	detail?: string;
}

/**
 * Create one Example per poster in `dir` and attach the image.
 *
 * `inputData` carries the filename rather than being empty: it gives the run a
 * human-readable handle in the UI, and `source_url` is passed through so the
 * model has somewhere to copy it from instead of inventing one. Posters
 * themselves carry no URL, so it stays empty here.
 *
 * Re-running skips posters that already have an Example, keyed on source_file.
 */
export async function uploadPosters(
	client: Client,
	scenarioId: number,
	dir: string,
	options: { sourceUrls?: Record<string, string> } = {},
): Promise<UploadResult[]> {
	const entries = (await readdir(dir)).filter((name) =>
		POSTER_EXTENSIONS.has(extname(name).toLowerCase()),
	);
	entries.sort();

	const existing = new Set(
		(await listExamples(client, scenarioId)).map((e) => e.sourceFile),
	);
	const results: UploadResult[] = [];

	for (const name of entries) {
		if (existing.has(name)) {
			results.push({ sourceFile: name, exampleId: null, status: "skipped-existing" });
			continue;
		}
		try {
			const created = await client.post<{ item?: { id: number }; id?: number }>(
				"/examples/item",
				{
					inputData: encodeInputContext({
						source_file: name,
						source_url: options.sourceUrls?.[name] ?? "",
					}),
					inputDataType: "STRING",
					expectedOutputType: "JSON",
					scenario: { connect: { id: scenarioId } },
				},
			);
			const exampleId = created?.item?.id ?? created?.id;
			if (typeof exampleId !== "number") {
				throw new Error(`no example id in response: ${JSON.stringify(created)}`);
			}

			const form = new FormData();
			const path = join(dir, name);
			const mime = POSTER_EXTENSIONS.get(extname(name).toLowerCase())!;
			form.append("files", new File([await Bun.file(path).arrayBuffer()], name, {
				type: mime,
			}));
			await client.postForm(`/examples/item/${exampleId}/files`, form);

			results.push({ sourceFile: name, exampleId, status: "created" });
		} catch (error) {
			results.push({
				sourceFile: name,
				exampleId: null,
				status: "failed",
				detail: error instanceof Error ? error.message : String(error),
			});
		}
	}
	return results;
}

/**
 * Write ground truth for one example. Always canonicalised on the way in, so
 * labels and model output are ordered identically before PipeSmith's positional
 * array comparison sees them.
 */
export async function setLabel(
	client: Client,
	exampleId: number,
	extraction: Extraction,
): Promise<void> {
	await client.put(`/examples/item/${exampleId}`, {
		expectedOutput: canonicalize(extraction),
		expectedOutputType: "JSON",
	});
}

/** Absolute path of a poster on disk, for reading the image directly. */
export const posterPath = (dir: string, sourceFile: string) =>
	join(dir, basename(sourceFile));
