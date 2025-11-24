import { OutputType } from "../../../generated/prisma_client";
import path from "path";
import { ExampleInputCreate } from "@prismabox/Example";
import * as ExamplesModel from "./model";
import Papa from "papaparse";
import { notEmpty } from "@be/helpers";
import { prisma } from "../../db/db";
import { exampleInputCharsCount } from "@db/helpers/example-chars-count";
import { Prisma } from "../../../generated/prisma_client";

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

export const addItem = async (
	body: typeof ExampleInputCreate.static & { fileURLs?: string[] },
) => {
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

	const firstRowAsHeader = options?.firstRowAsHeader ?? true;

	const results = Papa.parse(csvText, {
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
			if (!row || !Array.isArray(row) || row.length !== 2) {
				return;
			}
			return {
				inputData: {
					text: row[0],
				},
				inputDataCharsCount: row[0].length,
				scenarioId: Number(scenarioId),
				expectedOutput: row[1],
				expectedOutputType: OutputType.STRING,
			};
		})
		.filter(notEmpty);

	if (items.length === 0) {
		throw new Error("No valid data found in CSV file");
	}

	void processUpdateOfInputData(Number(scenarioId));

	const createdItems = await prisma.example.createMany({
		data: items,
	});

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
	});

	await prisma.scenario.update({
		where: {
			id: scenarioId,
		},
		data: {
			avgChars: agg._avg.inputDataCharsCount,
			minChars: agg._min.inputDataCharsCount,
			maxChars: agg._max.inputDataCharsCount,
		},
	});
};
