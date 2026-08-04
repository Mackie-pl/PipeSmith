import { InputOutputType } from "../../../generated/prisma_client";
import path from "path";
import { ExampleInputCreate } from "@prismabox/Example";
import * as ExamplesModel from "./model";
import Papa from "papaparse";
import { notEmpty } from "@be/helpers";
import { prisma } from "../../db/db";
import { exampleInputCharsCount } from "@db/helpers/example-chars-count";
import { Prisma } from "../../../generated/prisma_client";
import { clearAndValidateEnumValues, getOnlyEnumValues } from "./helpers/enum";
import { asOutputSchema } from "@be/types/output-schema-sanitize";
import { fileStorageService } from "../files/service";
import { MyError } from "../../error-handling";

export const getItems = async (
	scenarioId?: number,
	page?: number,
	pageSize?: number,
) => {
	const items = await prisma.example.findMany({
		where: {
			scenarioId,
		},
		include: {
			files: true,
		},
		take: pageSize,
		skip: ((page ?? 1) - 1) * (pageSize ?? 10),
	});

	return {
		items,
	};
};

export const getRandomItems = async (
	scenarioId: number | undefined,
	count: number,
) => {
	const allIds = await prisma.example.findMany({
		where: {
			scenarioId,
		},
		select: {
			id: true,
		},
	});

	allIds.sort(() => Math.random() - 0.5);
	const randomIds = allIds.slice(0, count).map((gift) => gift.id);

	const items = await prisma.example.findMany({
		where: { id: { in: randomIds } },
	});
	return {
		items,
	};
};

export const getItem = async (id: number) => {
	const item = await prisma.example.findUnique({
		where: {
			id,
		},
		include: {
			files: true,
		},
	});

	return {
		item,
	};
};

export const addItem = async (body: ExamplesModel.addItemBody) => {
	const inputData =
		typeof body.inputData === "string"
			? { text: body.inputData }
			: body.inputData;
	const charsCount = exampleInputCharsCount(inputData);
	const item = await prisma.example.create({
		data: {
			inputData,
			inputDataCharsCount: charsCount,
			scenarioId: body.scenario.connect.id,
			files: {
				create: body.fileURLs?.map((url) => ({
					sourceUrl: url,
					sourceType: "REMOTE",
					filename: path.basename(url),
				})),
			},
			expectedOutput: body.expectedOutput,
			expectedOutputType: body.expectedOutputType,
		},
	});

	void processUpdateOfInputData(item.scenarioId);

	return {
		item,
	};
};

export const addItems = async (body: ExamplesModel.addItemBody[]) => {
	const itemsData = body.map((b) => {
		const inputData =
			typeof b.inputData === "string"
				? { text: b.inputData }
				: b.inputData;
		const charsCount = exampleInputCharsCount(inputData);
		return {
			inputData,
			inputDataCharsCount: charsCount,
			scenarioId: b.scenario.connect.id,
			files: b.fileURLs?.length
				? {
						create: b.fileURLs.map((url) => ({
							sourceUrl: url,
							sourceType: "REMOTE",
							filename: path.basename(url),
						})),
					}
				: undefined,
			expectedOutput: b.expectedOutput,
			expectedOutputType: b.expectedOutputType,
		};
	});

	const createdItems = await prisma.example.createMany({
		data: itemsData,
	});

	void processUpdateOfInputData(itemsData[0].scenarioId);

	return {
		items: createdItems.count,
	};
};

export const importExamples = async (
	body: ExamplesModel.importExamplesBody,
) => {
	const { scenarioId, file, text, options } = body;

	// if file is provided, read it and parse it
	let csvText = "";
	if (file) {
		csvText = await file.text();
	} else if (text) {
		csvText = text;
	} else {
		throw new Error("No file or text provided");
	}

	const scenario = await prisma.scenario.findUnique({
		where: {
			id: Number(scenarioId),
		},
	});

	if (!scenario) {
		throw new Error("Scenario not found");
	}

	// Converted rather than checked: a scenario whose schema is stored as plain
	// JSON Schema still has a usable schema, and dropping it here meant an import
	// silently stopped validating enum values against it.
	const expectedOutputSchema =
		asOutputSchema(scenario.expectedOutputSchema) ?? undefined;

	const mappingRaw = body.options?.mapping ?? [
		{ isInput: true, fieldName: "text" },
		{ isInput: false, fieldName: "" },
	];
	const mapping = mappingRaw.map((m, order) => ({
		...m,
		order,
	}));
	const inputMappings = mapping.filter((m) => m.isInput);
	const outputMappings = mapping.filter((m) => !m.isInput);

	const firstRowAsHeader = options?.firstRowAsHeader ?? true;

	const results = Papa.parse<string[] | undefined>(csvText, {
		skipEmptyLines: true,
		// header: this.firstRowAsHeader(),
	});

	if (results.errors.length > 0) {
		console.log(results.errors);
		throw new Error("Invalid CSV file");
	}

	const data = results.data;

	// TODO for now, only accept 2 columns: input and output as strings
	if (firstRowAsHeader && data.length > 0) {
		data.shift();
	}

	const items = data
		.map((row) => {
			if (
				!row ||
				!Array.isArray(row) ||
				row.length !== mapping.length ||
				mapping.length < 2
			) {
				return;
			}

			const inputData: Record<string, string> = {};

			inputMappings.forEach((m) => {
				inputData[m.fieldName] = row[m.order];
			});

			let expectedOutput: string | undefined | object;
			let expectedOutputType: InputOutputType = InputOutputType.STRING;
			switch (scenario.expectedOutputType) {
				case "STRING":
					expectedOutput = row[outputMappings[0].order];
					break;
				case "ENUM": {
					expectedOutputType = InputOutputType.ENUM;
					expectedOutput = row[outputMappings[0].order];
					// now check if expected output would fit in available enum values
					const allowedValues =
						getOnlyEnumValues(expectedOutputSchema);
					expectedOutput = clearAndValidateEnumValues(
						allowedValues,
						expectedOutput,
					);
					break;
				}
				case "JSON": {
					expectedOutputType = InputOutputType.JSON;
					expectedOutput = outputMappings.reduce<
						Record<string, string>
					>((acc, m) => {
						acc[m.fieldName] = row[m.order];
						return acc;
					}, {});
					break;
				}
				default:
					expectedOutput = "";
					break;
			}
			// outputMappings.forEach((m) => {
			// 	expectedOutput = row[m.order];
			// });

			return {
				inputData: {
					text: row[0],
				},
				inputDataCharsCount: row[0].length,
				scenarioId: Number(scenarioId),
				expectedOutput,
				expectedOutputType,
			};
		})
		.filter(notEmpty);

	if (items.length === 0) {
		throw new Error("No valid data found in CSV file");
	}

	const createdItems = await prisma.example.createMany({
		data: items,
	});

	void processUpdateOfInputData(Number(scenarioId));

	return {
		items: createdItems,
	};
};

export const updateItem = async (
	id: number,
	body: typeof ExamplesModel.updateItemBody.static,
) => {
	const { fileURLs, filesToDeleteIds, ...updateData } = body;

	const inputData =
		typeof updateData.inputData === "string"
			? { text: updateData.inputData }
			: updateData.inputData;

	const charsCount = exampleInputCharsCount(inputData);

	// Build file operations
	const fileOperations:
		| Prisma.AssetUncheckedUpdateManyWithoutExampleNestedInput
		| Prisma.AssetUpdateManyWithoutExampleNestedInput = {};

	if (filesToDeleteIds && filesToDeleteIds.length > 0) {
		fileOperations.deleteMany = {
			id: { in: filesToDeleteIds },
		};
	}

	if (fileURLs && fileURLs.length > 0) {
		fileOperations.create = fileURLs.map((url) => ({
			sourceUrl: url,
			sourceType: "REMOTE",
			filename: path.basename(url),
		}));
	}

	const item = await prisma.example.update({
		where: {
			id,
		},
		data: {
			...updateData,
			inputData,
			inputDataCharsCount: charsCount,
			...(Object.keys(fileOperations).length > 0 && {
				files: fileOperations,
			}),
		},
	});

	void processUpdateOfInputData(item.scenarioId);

	return {
		item,
	};
};

export const addFilesToItem = async (id: number, files: File[]) => {
	const example = await prisma.example.findUnique({ where: { id } });
	if (!example) {
		throw new MyError("Example not found", 404);
	}

	// the browser may append parameters, e.g. "text/plain;charset=utf-8"
	const mimeTypeOf = (file: File) =>
		file.type.split(";")[0].trim().toLowerCase();

	const unsupported = files.find(
		(file) =>
			!ExamplesModel.ALLOWED_ASSET_MIME_TYPES.includes(
				mimeTypeOf(
					file,
				) as (typeof ExamplesModel.ALLOWED_ASSET_MIME_TYPES)[number],
			),
	);
	if (unsupported) {
		throw new MyError(
			`File type "${mimeTypeOf(unsupported) || "unknown"}" is not supported. Allowed: ${ExamplesModel.ALLOWED_ASSET_MIME_TYPES.join(", ")}`,
			415,
		);
	}

	const assets = [];
	for (const file of files) {
		const asset = await fileStorageService.saveLocalFile(
			{
				filename: file.name,
				buffer: new Uint8Array(await file.arrayBuffer()),
				mimeType: mimeTypeOf(file),
			},
			id,
		);
		assets.push(asset);
	}

	return { files: assets };
};

export const deleteItem = async (id: number) => {
	const item = await prisma.example.delete({
		where: {
			id,
		},
	});

	return {
		item,
	};
};

export const deleteAllItems = async (scenarioId: number) => {
	const items = await prisma.example.deleteMany({
		where: {
			scenarioId,
		},
	});

	return {
		items,
	};
};

const processUpdateOfInputData = async (scenarioId: number) => {
	const agg = await prisma.example.aggregate({
		where: {
			scenarioId,
		},
		_avg: {
			inputDataCharsCount: true,
		},
		_min: {
			inputDataCharsCount: true,
		},
		_max: {
			inputDataCharsCount: true,
		},
		_count: {
			id: true,
		},
	});

	await prisma.scenario.update({
		where: {
			id: scenarioId,
		},
		data: {
			avgChars: agg._avg.inputDataCharsCount,
			minChars: agg._min.inputDataCharsCount,
			maxChars: agg._max.inputDataCharsCount,
			examplesCount: agg._count.id,
		},
	});
};
