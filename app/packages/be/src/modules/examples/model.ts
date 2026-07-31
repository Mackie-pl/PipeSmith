import { t } from "elysia";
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

export const ALLOWED_ASSET_MIME_TYPES = [
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/gif",
	"application/pdf",
] as const;

export const uploadItemFilesBody = t.Object({
	files: t.Files({
		maxSize: "20m",
	}),
});

export type uploadItemFilesBody = typeof uploadItemFilesBody.static;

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

export const generateExamplesBody = t.Object({
	scenarioId: t.Number(),
	count: t.Number(),
	prompt: t.String(),
	variantId: t.Number(),
	modelId: t.Number(),
	modelName: t.String(),
});
export type generateExamplesBody = typeof generateExamplesBody.static;
