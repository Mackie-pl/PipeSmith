// Output Schema validation (recursive)
import { t, TSchema } from "elysia";

// Common properties shared by all schema types
const CommonProps = t.Object({
	description: t.Optional(t.String()),
	enum: t.Optional(
		t.Array(t.Union([t.String(), t.Number(), t.Null(), t.Boolean()])),
	),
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
	properties?: Record<string, OutputSchema>;
	required?: string[];
}

export function isEnum(
	schema: OutputSchema | undefined | null,
): schema is { type: "string"; enum: string[] } {
	if (!schema) return false;
	return "enum" in schema;
}
