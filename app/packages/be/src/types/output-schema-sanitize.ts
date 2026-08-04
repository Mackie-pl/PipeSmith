/**
 * Conversion between "whatever JSON Schema-ish thing we were handed" and the
 * non-standard dialect described by ./output-schema, in both directions.
 *
 * Three producers feed the inbound direction: an LLM asked to infer a schema
 * from sample data, TypeBox output from a pasted `Type.Object({...})`
 * definition, and a schema stored as plain JSON Schema before anything
 * normalized it. All reach for standard keywords the dialect does not have
 * (`minimum`/`maximum`, `anyOf`, `const`), so the mapping lives here rather than
 * in any one caller. Outbound, {@link toJsonSchema} is what a provider and the
 * example editor are both given, so the value a model is asked for and the value
 * the UI calls valid are the same set.
 *
 * Imported by the admin frontend as well - keep this module free of any
 * dependencies at all, not just server-only ones. It is on the read path of
 * every schema the UI shows, and importing ./output-schema from here would pull
 * TypeBox and elysia into the browser bundle.
 */

import type { OutputSchema } from "@be/types/output-schema";

export const STRING_FORMATS = ["date", "time", "date-time", "email", "uri", "uuid"];

export type OutputSchemaTypeName =
	| "string"
	| "number"
	| "integer"
	| "boolean"
	| "object"
	| "array";

/** Keys every node may carry, whatever its `type`. */
export const COMMON_KEYS = ["type", "description", "enum", "nullable"] as const;

/** Keys each `type` may carry on top of {@link COMMON_KEYS}. */
export const KEYS_BY_TYPE: Record<OutputSchemaTypeName, string[]> = {
	object: ["properties", "required", "additionalProperties"],
	array: ["items", "minItems", "maxItems", "uniqueItems"],
	string: ["maxLength", "minLength", "pattern", "format"],
	number: ["min", "max"],
	integer: ["min", "max"],
	boolean: [],
};

type EnumValue = string | number | boolean | null;

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);

const isEnumValue = (v: unknown): v is EnumValue =>
	typeof v === "string" ||
	typeof v === "number" ||
	typeof v === "boolean" ||
	v === null;

/** The dialect has no `const`, and models enums as `type` + `enum`. */
const typeOfEnumValues = (values: EnumValue[]) => {
	const first = values.find((v) => v !== null);
	if (typeof first === "number") return Number.isInteger(first) ? "integer" : "number";
	if (typeof first === "boolean") return "boolean";
	return "string";
};

/**
 * TypeBox renders `Type.Union([Type.Literal("a"), Type.Literal("b")])` as
 * `{ anyOf: [{ const: "a" }, { const: "b" }] }` and a bare `Type.Literal("a")`
 * as `{ const: "a" }`. Collapse both into a dialect enum.
 */
const enumFromConsts = (input: Record<string, unknown>): EnumValue[] | null => {
	if ("const" in input && isEnumValue(input["const"])) {
		return [input["const"]];
	}
	const union = input["anyOf"] ?? input["oneOf"];
	if (!Array.isArray(union) || union.length === 0) return null;

	const values: EnumValue[] = [];
	for (const member of union) {
		if (!isRecord(member)) return null;
		if ("const" in member && isEnumValue(member["const"])) {
			values.push(member["const"]);
			continue;
		}
		// `Type.Enum` and some producers emit single-value `enum`s instead.
		if (
			Array.isArray(member["enum"]) &&
			member["enum"].length === 1 &&
			isEnumValue(member["enum"][0])
		) {
			values.push(member["enum"][0]);
			continue;
		}
		return null;
	}
	return values;
};

/** `{ "type": "null" }`, the member that makes a union nullable. */
const isNullNode = (node: unknown) =>
	isRecord(node) &&
	(node["type"] === "null" ||
		(Array.isArray(node["type"]) &&
			node["type"].length === 1 &&
			node["type"][0] === "null"));

/**
 * Returns null for nodes that cannot be salvaged, so callers can drop them.
 */
export const sanitizeToOutputSchema = (
	input: unknown,
): Record<string, unknown> | null => {
	if (!isRecord(input)) return null;

	// Literals and unions-of-literals become enums before anything else, since
	// those nodes carry no `type` of their own.
	const enumValues = enumFromConsts(input);
	if (enumValues?.length) {
		const out: Record<string, unknown> = {
			type: typeOfEnumValues(enumValues),
			enum: enumValues,
		};
		if (enumValues.includes(null) || input["nullable"] === true)
			out["nullable"] = true;
		if (typeof input["description"] === "string")
			out["description"] = input["description"];
		return out;
	}

	// A union we cannot flatten: fall back to its first usable member rather than
	// dropping the property entirely. `X | null` is the common shape here, and the
	// dialect *can* express that much.
	const union = input["anyOf"] ?? input["oneOf"];
	if (!("type" in input) && Array.isArray(union)) {
		const nullable = union.some(isNullNode);
		for (const member of union) {
			if (isNullNode(member)) continue;
			const sanitized = sanitizeToOutputSchema(member);
			if (sanitized) {
				if (nullable) sanitized["nullable"] = true;
				// The annotation sits on the union, not on the branch:
				// `Type.Union([X, Type.Null()], { description })` is how a
				// nullable field is written, and the note describes the field.
				// Without this it was dropped on exactly the fields most likely
				// to carry one, and the model never saw it.
				if (typeof input["description"] === "string")
					sanitized["description"] = input["description"];
				return sanitized;
			}
		}
		return null;
	}

	// "type": ["string", "null"] -> "string", nullable
	let type = input["type"];
	let nullableType = false;
	if (Array.isArray(type)) {
		nullableType = type.includes("null");
		type = type.find((t) => typeof t === "string" && t !== "null");
	}
	if (typeof type !== "string") {
		// A node with properties but no type is almost always meant to be an object.
		type =
			"properties" in input ? "object" : "items" in input ? "array" : null;
	}
	if (typeof type !== "string" || !(type in KEYS_BY_TYPE)) return null;

	const out: Record<string, unknown> = { type };

	if (typeof input["description"] === "string")
		out["description"] = input["description"];

	if (Array.isArray(input["enum"])) {
		const values = input["enum"].filter(isEnumValue);
		if (values.length) out["enum"] = values;
		if (values.includes(null)) out["nullable"] = true;
	}

	// OpenAPI 3.0 spells it exactly as we do; the other two spellings were
	// normalised above.
	if (nullableType || input["nullable"] === true) out["nullable"] = true;

	// Standard JSON Schema spellings -> ours.
	const source: Record<string, unknown> = { ...input };
	if (source["min"] === undefined && typeof source["minimum"] === "number")
		source["min"] = source["minimum"];
	if (source["max"] === undefined && typeof source["maximum"] === "number")
		source["max"] = source["maximum"];

	switch (type) {
		case "object": {
			const properties: Record<string, unknown> = {};
			if (isRecord(source["properties"])) {
				for (const [name, value] of Object.entries(source["properties"])) {
					const child = sanitizeToOutputSchema(value);
					if (child) properties[name] = child;
				}
			}
			out["properties"] = properties;
			const required = Array.isArray(source["required"])
				? source["required"].filter(
						(r): r is string =>
							typeof r === "string" && r in properties,
					)
				: [];
			out["required"] = required;
			if (typeof source["additionalProperties"] === "boolean")
				out["additionalProperties"] = source["additionalProperties"];
			break;
		}
		case "array": {
			const items = sanitizeToOutputSchema(source["items"]);
			if (!items) return null; // an array without a valid item schema is unusable
			out["items"] = items;
			for (const key of ["minItems", "maxItems"])
				if (typeof source[key] === "number") out[key] = source[key];
			if (typeof source["uniqueItems"] === "boolean")
				out["uniqueItems"] = source["uniqueItems"];
			break;
		}
		case "string": {
			for (const key of KEYS_BY_TYPE[type]) {
				const value = source[key];
				if (key === "format") {
					if (typeof value === "string" && STRING_FORMATS.includes(value))
						out[key] = value;
				} else if (key === "pattern") {
					if (typeof value === "string") out[key] = value;
				} else if (typeof value === "number") {
					out[key] = value;
				}
			}
			break;
		}
		case "number":
		case "integer": {
			for (const key of KEYS_BY_TYPE[type])
				if (typeof source[key] === "number") out[key] = source[key];
			break;
		}
	}

	return out;
};

/**
 * Is this already the dialect, node for node?
 *
 * Deliberately as lenient about unknown keywords as the TypeBox definition the
 * backend validates with - a node with a stray key is still a node the dialect
 * accepts, and rewriting a schema over one would be worse than leaving it. What
 * it does insist on is a `type` it knows, everywhere, which is exactly what a
 * schema written as standard JSON Schema does not have.
 */
export const isOutputSchemaNode = (value: unknown): boolean => {
	if (!isRecord(value)) return false;

	const type = value["type"];
	if (typeof type !== "string" || !(type in KEYS_BY_TYPE)) return false;

	if (isRecord(value["properties"])) {
		for (const child of Object.values(value["properties"])) {
			if (!isOutputSchemaNode(child)) return false;
		}
	}
	if (type === "array" && !isOutputSchemaNode(value["items"])) return false;

	return true;
};

/**
 * Whatever was stored -> the dialect, or null when it cannot be expressed.
 *
 * Schemas reach us in two shapes: our own dialect, and standard JSON Schema
 * (TypeBox output, a hand-written `anyOf`, an LLM's idea of a schema). Consumers
 * used to assume the first and quietly mangled the second - a node the dialect
 * has no `type` for was read as a string, so `"max": null` under an
 * `integer | null` union was reported as "Expected string" in the example editor.
 *
 * A schema that already is the dialect comes back by identity, so this is safe
 * on the read path: nothing the user saved is rewritten, and a caller can tell a
 * converted schema from an untouched one by comparing references.
 */
export const asOutputSchema = (value: unknown): OutputSchema | null => {
	if (isOutputSchemaNode(value)) return value as OutputSchema;
	return (sanitizeToOutputSchema(value) as OutputSchema | null) ?? null;
};

/**
 * The dialect -> standard JSON Schema.
 *
 * Two things need translating. `nullable` is spelled as a type union in JSON
 * Schema, which the dialect deliberately cannot express; `min`/`max` are the
 * dialect's names for `minimum`/`maximum`, renamed on the way in by
 * {@link sanitizeToOutputSchema} and so meaningless to anything downstream until
 * they are renamed back. Values are copied, so the schema passed in is never
 * mutated.
 */
export const toJsonSchema = (
	schema: OutputSchema,
): Record<string, unknown> => {
	const {
		nullable,
		min,
		max,
		...rest
	} = schema as Record<string, unknown> & {
		nullable?: boolean;
		min?: number;
		max?: number;
	};
	const out: Record<string, unknown> = { ...rest };

	if (typeof min === "number") out["minimum"] = min;
	if (typeof max === "number") out["maximum"] = max;

	if (isRecord(out["properties"])) {
		out["properties"] = Object.fromEntries(
			Object.entries(out["properties"]).map(([name, child]) => [
				name,
				toJsonSchema(child as OutputSchema),
			]),
		);
	}
	if (out["items"]) {
		out["items"] = toJsonSchema(out["items"] as OutputSchema);
	}

	if (nullable) {
		out["type"] = [out["type"], "null"];
		// An `enum` is checked independently of `type`, so null has to be a member
		// of it too or the union would never actually admit null.
		if (Array.isArray(out["enum"]) && !out["enum"].includes(null)) {
			out["enum"] = [...out["enum"], null];
		}
	}

	return out;
};
