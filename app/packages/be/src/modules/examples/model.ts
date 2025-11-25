import { t, TSchema } from "elysia";
import { Asset } from "@prismabox/Asset";
import { ExampleInputCreate, ExampleInputUpdate } from "@prismabox/Example";

export const importExamplesOptions = t.Object({
	separator: t.Optional(t.String()),
	firstRowAsHeader: t.Optional(t.Boolean()),
	mapping: t.Optional(
		t.Array(
			t.Object({
				isInput: t.Boolean(),
				fieldName: t.String(),
			}),
		),
	),
});

export type ImportExamplesOptions = typeof importExamplesOptions.static;

// Define a DTO for Elysia validation
export const addItemBody = t.Composite([
	ExampleInputCreate,
	t.Object({
		fileURLs: t.Optional(t.Array(t.String())),
	}),
]);

// Define it as TypeScript type
export type addItemBody = typeof addItemBody.static;

export const updateItemBody = t.Composite([
	ExampleInputUpdate,
	t.Object({
		fileURLs: t.Optional(t.Array(t.String())),
		filesToDeleteIds: t.Optional(t.Array(t.Number())),
	}),
]);

// Define it as TypeScript type
export type updateItemBody = typeof updateItemBody.static;

export const getItemsByScenarioIdBody = t.Object({
	scenarioId: t.Optional(t.Number()),
	page: t.Optional(t.Number()),
	pageSize: t.Optional(t.Number()),
});

export const importExamplesBody = t.Object({
	scenarioId: t.Union([t.String(), t.Number()]),
	file: t.Optional(
		t.File({
			// type: ["text/csv", "text/plain"],
			maxSize: "5m",
		}),
	),
	text: t.Optional(t.String()),
	options: t.Optional(importExamplesOptions),
});

export type importExamplesBody = typeof importExamplesBody.static;

export type getItemsByScenarioIdBody = typeof getItemsByScenarioIdBody.static;

// Repeat for other models
export const addItemResponse = t.Object({
	item: t.Object({
		id: t.Number(),
		input: t.String(),
		files: t.Optional(t.Array(Asset)),
	}),
});

export type addItemResponse = typeof addItemResponse.static;

// Output Schema validation (recursive)
export const OutputSchemaNumber = t.Object({
	type: t.Literal("number"),
	min: t.Optional(t.Number()),
	max: t.Optional(t.Number()),
});

export const OutputSchemaString = t.Object({
	type: t.Literal("string"),
	maxLength: t.Optional(t.Number()),
	minLength: t.Optional(t.Number()),
});

export const OutputSchemaBoolean = t.Object({
	type: t.Literal("boolean"),
});

export const OutputSchemaEnum = t.Object({
	type: t.Literal("enum"),
	enum: t.Array(t.String()),
});

// Factory functions for recursive types (need Self reference)
const OutputSchemaArray = <T extends TSchema>(Self: T) =>
	t.Object({
		type: t.Literal("array"),
		items: Self,
	});

const OutputSchemaObject = <T extends TSchema>(Self: T) =>
	t.Object({
		type: t.Literal("object"),
		properties: t.Record(t.String(), Self),
		required: t.Optional(t.Array(t.String())),
	});

// Use t.Recursive for self-referencing types
export const OutputSchema = t.Recursive((Self) =>
	t.Union([
		OutputSchemaNumber,
		OutputSchemaString,
		OutputSchemaBoolean,
		OutputSchemaEnum,
		OutputSchemaArray(Self),
		OutputSchemaObject(Self),
	]),
);

export type OutputSchema = typeof OutputSchema.static;

export interface OutputSchemaObject {
	type: "object";
	properties: Record<string, OutputSchema>;
	required?: string[];
}
