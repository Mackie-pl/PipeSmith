/**
 * The meta-schema: a JSON Schema describing what a valid {@link OutputSchema}
 * looks like, used to lint the scenario config's raw JSON buffer.
 *
 * It has to mirror `./output-schema` exactly. Anything the dialect allows but
 * this omits is reported as "Property X is not allowed" on a perfectly valid
 * schema; anything this allows but the dialect rejects is a schema that lints
 * clean and then fails to save. The per-type key lists come from the sanitizer
 * so the three cannot drift apart.
 *
 * Lives here rather than in the editor component so the same object can be
 * checked against real schemas in tests - keep it free of browser dependencies.
 */

import { KEYS_BY_TYPE, STRING_FORMATS } from "@be/types/output-schema-sanitize";

const NODE = "#/definitions/node";

/** Legal on every node, whatever its type. */
const common = {
	type: {
		type: "string",
		enum: Object.keys(KEYS_BY_TYPE),
		description: "The type of the value",
	},
	description: {
		type: "string",
		description: "Human-readable note passed to the model",
	},
	enum: {
		type: "array",
		minItems: 1,
		items: {
			type: ["string", "number", "boolean", "null"],
		},
		description: "Restricts the value to this list",
	},
	nullable: {
		type: "boolean",
		description:
			'The value may be null. Separate from "required", which controls whether it is present at all',
	},
} as const;

/** Per-type key schemas, keyed exactly as `KEYS_BY_TYPE` lists them. */
const byKey: Record<string, unknown> = {
	properties: {
		type: "object",
		description: "Fields of this object",
		additionalProperties: { $ref: NODE },
	},
	required: {
		type: "array",
		items: { type: "string" },
		description: "Names of the fields that must be present",
	},
	additionalProperties: { type: "boolean" },
	items: { $ref: NODE, description: "Schema every element must match" },
	minItems: { type: "integer", minimum: 0 },
	maxItems: { type: "integer", minimum: 0 },
	uniqueItems: { type: "boolean" },
	minLength: { type: "integer", minimum: 0 },
	maxLength: { type: "integer", minimum: 0 },
	pattern: { type: "string", description: "Regular expression" },
	format: { type: "string", enum: STRING_FORMATS },
	min: { type: "number", description: "Minimum value" },
	max: { type: "number", description: "Maximum value" },
};

const branchFor = (type: string, keys: string[]) => ({
	if: {
		required: ["type"],
		properties: { type: { const: type } },
	},
	then: {
		properties: {
			...common,
			...Object.fromEntries(keys.map((key) => [key, byKey[key]])),
		},
		// Everything legal for this type is listed above, so anything else
		// really is a mistake.
		additionalProperties: false,
	},
});

export const outputSchemaMetaSchema = (): Record<string, unknown> => ({
	$ref: NODE,
	definitions: {
		node: {
			type: "object",
			required: ["type"],
			properties: common,
			allOf: Object.entries(KEYS_BY_TYPE).map(([type, keys]) =>
				branchFor(type, keys),
			),
			description: "Output schema node with type-specific properties",
		},
	},
});
