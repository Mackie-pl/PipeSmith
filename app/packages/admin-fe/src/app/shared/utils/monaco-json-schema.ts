/**
 * Monaco's JSON diagnostics are global: `setDiagnosticsOptions` replaces the
 * entire schema list, so the last editor to call it wins and every other
 * editor's schema disappears.
 *
 * That matters here because two very different things are linted as JSON - the
 * scenario's output *schema* (validated against the meta-schema) and an
 * example's expected *value* (validated against that scenario's schema). Each
 * registers under its own model URI and they must coexist, or a value gets
 * checked against the meta-schema and every field is suddenly "not allowed".
 */

interface MonacoJsonSchemaEntry {
	uri: string;
	fileMatch: string[];
	schema: unknown;
}

/** Keyed by model URI, which is what `fileMatch` matches on. */
const registry = new Map<string, MonacoJsonSchemaEntry>();

const monacoJson = () =>
	(globalThis as unknown as { monaco?: any }).monaco?.languages?.json;

const apply = () => {
	monacoJson()?.jsonDefaults.setDiagnosticsOptions({
		validate: true,
		allowComments: false,
		schemas: [...registry.values()],
	});
};

/**
 * Lint the model at `modelUri` against `schema`, leaving other editors' schemas
 * in place. Re-registering the same model replaces only its own entry.
 */
export const registerMonacoJsonSchema = (
	modelUri: string,
	schema: unknown,
): void => {
	registry.set(modelUri, {
		// Unique per model: two entries sharing a `uri` are one schema to Monaco.
		uri: `inmemory://schema/${encodeURIComponent(modelUri)}`,
		fileMatch: [modelUri],
		schema,
	});
	apply();
};

/** Drops a model's schema, e.g. when its editor is destroyed. */
export const unregisterMonacoJsonSchema = (modelUri: string): void => {
	if (registry.delete(modelUri)) apply();
};
