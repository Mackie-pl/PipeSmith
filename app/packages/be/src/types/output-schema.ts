// Output Schema validation (recursive)
import { t, TSchema } from "elysia";

// Common properties shared by all schema types
const CommonProps = t.Object({
	description: t.Optional(t.String()),
	enum: t.Optional(
		t.Array(t.Union([t.String(), t.Number(), t.Null(), t.Boolean()])),
	),
	/**
	 * The value may also be `null`. The dialect has no unions, so this is how a
	 * nullable field is spelled; {@link toJsonSchema} expands it back into
	 * `"type": ["string", "null"]` on the way out to a provider.
	 *
	 * Distinct from being absent from `required`: a nullable field still has to be
	 * present, it may just hold nothing.
	 */
	nullable: t.Optional(t.Boolean()),
});

const withCommon = <T extends TSchema>(schema: T) =>
	t.Intersect([CommonProps, schema]);

export const OutputSchemaNumber = withCommon(
	t.Object({
		type: t.Union([t.Literal("number"), t.Literal("integer")]),
		min: t.Optional(t.Number()),
		max: t.Optional(t.Number()),
	}),
);

export const OutputSchemaString = withCommon(
	t.Object({
		type: t.Literal("string"),
		maxLength: t.Optional(t.Number()),
		minLength: t.Optional(t.Number()),
		pattern: t.Optional(t.String()),
		format: t.Optional(
			t.Union([
				t.Literal("date"),
				t.Literal("time"),
				t.Literal("date-time"),
				t.Literal("email"),
				t.Literal("uri"),
				t.Literal("uuid"),
			]),
		),
	}),
);

export const OutputSchemaBoolean = withCommon(
	t.Object({
		type: t.Literal("boolean"),
	}),
);

// Factory functions for recursive types (need Self reference)
const OutputSchemaArray = <T extends TSchema>(Self: T) =>
	withCommon(
		t.Object({
			type: t.Literal("array"),
			items: Self,
			minItems: t.Optional(t.Number()),
			maxItems: t.Optional(t.Number()),
			uniqueItems: t.Optional(t.Boolean()),
		}),
	);

const OutputSchemaObject = <T extends TSchema>(Self: T) =>
	withCommon(
		t.Object({
			type: t.Literal("object"),
			properties: t.Optional(t.Record(t.String(), Self)),
			required: t.Optional(t.Array(t.String())),
			additionalProperties: t.Optional(t.Boolean()),
		}),
	);

// Use t.Recursive for self-referencing types
export const OutputSchema = t.Recursive((Self) =>
	t.Union([
		OutputSchemaNumber,
		OutputSchemaString,
		OutputSchemaBoolean,
		OutputSchemaArray(Self),
		OutputSchemaObject(Self),
	]),
);

export type OutputSchema = typeof OutputSchema.static;

export interface OutputSchemaObject {
	type: "object";
	description?: string;
	nullable?: boolean;
	properties?: Record<string, OutputSchema>;
	required?: string[];
}

/**
 * Both conversions live in `./output-schema-sanitize`, which has no imports of
 * its own: the admin frontend calls them on every read of a scenario's schema,
 * and pulling this module in would drag TypeBox and elysia into its bundle for
 * two functions that never needed either.
 */
export { asOutputSchema, toJsonSchema } from "@be/types/output-schema-sanitize";

export function isEnum(
	schema: OutputSchema | undefined | null,
): schema is { type: "string"; enum: string[] } {
	if (!schema) return false;
	return "enum" in schema;
}

/** Everything OutputSchema understands, per `type`. Keep in sync with the
 *  branch definitions above. */
const COMMON_KEYWORDS = ["type", "description", "enum", "nullable"];
const KEYWORDS_BY_TYPE: Record<string, string[]> = {
	number: ["min", "max"],
	integer: ["min", "max"],
	string: ["maxLength", "minLength", "pattern", "format"],
	boolean: [],
	array: ["items", "minItems", "maxItems", "uniqueItems"],
	object: ["properties", "required", "additionalProperties"],
};
const SUPPORTED_TYPES = Object.keys(KEYWORDS_BY_TYPE);

/** JSON Schema constructs OutputSchema does not implement, with the reason -
 *  a bare "unsupported" leaves the author guessing at a workaround. */
const CONSTRUCT_HINTS: Record<string, string> = {
	anyOf: 'there is no way to express a union; for a nullable value use "nullable": true',
	oneOf: 'there is no way to express a union; for a nullable value use "nullable": true',
	allOf: "schema composition is not implemented; inline the combined shape instead",
	const: 'use "enum" with a single value instead',
	$ref: "references are not resolved; inline the referenced shape instead",
};
const UNSUPPORTED_CONSTRUCTS = Object.keys(CONSTRUCT_HINTS);

export interface OutputSchemaProblem {
	path: string;
	message: string;
}

/**
 * Explain *why* a candidate fails `OutputSchema`, node by node.
 *
 * `Value.Errors(OutputSchema, ...)` can only say "Expected union value" at the
 * root, because OutputSchema is a recursive union - which tells a caller
 * nothing about which field is wrong. This walks the candidate instead and
 * names the specific unsupported keyword or type, with a path to it.
 *
 * Note this reports the common authoring mistakes (JSON Schema constructs the
 * validator does not implement); it is a diagnostic aid, not a second
 * validator. `Value.Check` remains the source of truth.
 */
export function explainOutputSchemaProblems(
	candidate: unknown,
	path = "",
): OutputSchemaProblem[] {
	const at = path || "(root)";
	if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
		return [{ path: at, message: "expected a schema object" }];
	}

	const node = candidate as Record<string, unknown>;
	const problems: OutputSchemaProblem[] = [];
	const type = node["type"];

	if (typeof type !== "string") {
		// The usual cause: a union written as anyOf/oneOf, which carries no `type`.
		const construct = UNSUPPORTED_CONSTRUCTS.find((key) => key in node);
		problems.push({
			path: at,
			message: construct
				? `"${construct}" is not supported by OutputSchema (${CONSTRUCT_HINTS[construct]})`
				: `missing "type" (expected one of: ${SUPPORTED_TYPES.join(", ")})`,
		});
		return problems;
	}

	if (!SUPPORTED_TYPES.includes(type)) {
		problems.push({
			path: at,
			message: `type "${type}" is not supported (expected one of: ${SUPPORTED_TYPES.join(", ")})`,
		});
		return problems;
	}

	const allowed = [...COMMON_KEYWORDS, ...(KEYWORDS_BY_TYPE[type] ?? [])];
	for (const key of Object.keys(node)) {
		if (!allowed.includes(key)) {
			problems.push({
				path: at,
				message: `keyword "${key}" is not supported on type "${type}" (allowed: ${allowed.join(", ")})`,
			});
		}
	}

	if (type === "object" && node["properties"] && typeof node["properties"] === "object") {
		for (const [key, child] of Object.entries(
			node["properties"] as Record<string, unknown>,
		)) {
			problems.push(
				...explainOutputSchemaProblems(child, path ? `${path}.${key}` : key),
			);
		}
	}
	if (type === "array" && node["items"] !== undefined) {
		problems.push(
			...explainOutputSchemaProblems(node["items"], `${path || "(root)"}[]`),
		);
	}

	return problems;
}
