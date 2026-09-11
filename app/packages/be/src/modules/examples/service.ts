import { InputOutputType } from "../../../generated/prisma_client";
import path from "path";
import { ExampleInputCreate } from "@prismabox/Example";
import * as ExamplesModel from "./model";
import { parseExampleImport, detectImportFormat } from "../../types/example-import";
import { prisma } from "../../db/db";
import { exampleInputCharsCount } from "@db/helpers/example-chars-count";
import { Prisma } from "../../../generated/prisma_client";
import { clearAndValidateEnumValues, getOnlyEnumValues } from "./helpers/enum";
import { asOutputSchema } from "@be/types/output-schema-sanitize";
import { fileStorageService } from "../files/service";
import { MyError } from "../../error-handling";
import { validateExpectedOutput } from './validate-expected';

async function validateGroundTruth(scenarioId: number, value: unknown) {
	const scenario = await prisma.scenario.findUniqueOrThrow({ where: { id: scenarioId }, select: { expectedOutputSchema: true } });
	try { validateExpectedOutput(scenario.expectedOutputSchema, value); }
	catch (error) { throw new MyError((error as Error).message, 422); }
}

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
	await validateGroundTruth(body.scenario.connect.id, body.expectedOutput);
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
			expectedOutput: body.expectedOutput === null ? Prisma.DbNull : body.expectedOutput,
			expectedOutputType: body.expectedOutputType,
		},
	});

	void processUpdateOfInputData(item.scenarioId);

	return {
		item,
	};
};

export const addItems = async (body: ExamplesModel.addItemBody[]) => {
	if (!body.length) throw new MyError('Provide at least one example', 422);
	for (const [index, row] of body.entries()) {
		try { await validateGroundTruth(row.scenario.connect.id, row.expectedOutput); }
		catch (error) { throw new MyError(`Row ${index + 1}: ${(error as Error).message}`, 422); }
	}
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
			expectedOutput: b.expectedOutput === null ? Prisma.DbNull : b.expectedOutput,
			expectedOutputType: b.expectedOutputType,
		};
	});

	const createdItems = await prisma.$transaction(itemsData.map(data => prisma.example.create({ data: data as Prisma.ExampleUncheckedCreateInput, select: { id: true } })));

	void processUpdateOfInputData(itemsData[0].scenarioId);

	return {
		items: createdItems.length,
		exampleIds: createdItems.map(item => item.id),
	};
};

export const importExamples = async (body: ExamplesModel.importExamplesBody) => {
	const { scenarioId, file, text, options } = body;
	if ((file === undefined) === (text === undefined)) {
		throw new MyError('Provide exactly one file or text source.', 422);
	}
	const scenario = await prisma.scenario.findUnique({ where: { id: Number(scenarioId) } });
	if (!scenario) throw new MyError('Scenario not found', 404);
	const source = file ? await file.text() : text!;
	let rows;
	try {
		rows = parseExampleImport(source, options, file?.name);
		// Retain the existing CSV enum cleanup before validating ground truth.
		if ((options?.format ?? detectImportFormat(source, file?.name)) === 'csv' && scenario.expectedOutputType === 'ENUM') {
			const values = getOnlyEnumValues(asOutputSchema(scenario.expectedOutputSchema) ?? undefined);
			for (const row of rows) {
				if (typeof row.expectedOutput === 'string') row.expectedOutput = clearAndValidateEnumValues(values, row.expectedOutput);
				row.expectedOutputType = InputOutputType.ENUM;
			}
		}
	} catch (error) {
		throw new MyError((error as Error).message, 422);
	}
	const result = await addItems(rows.map(row => ({
		...row,
		scenario: { connect: { id: Number(scenarioId) } },
	})));
	return { items: { count: result.items }, exampleIds: result.exampleIds };
};

export const updateItem = async (
	id: number,
	body: typeof ExamplesModel.updateItemBody.static,
) => {
	const { fileURLs, filesToDeleteIds, ...updateData } = body;
	const current = await prisma.example.findUniqueOrThrow({ where: { id } });
	await validateGroundTruth(current.scenarioId, updateData.expectedOutput);

	const inputData =
		typeof updateData.inputData === "string"
			? { text: updateData.inputData }
			: updateData.inputData;

	const charsCount = inputData === undefined ? undefined : exampleInputCharsCount(inputData);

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
			...(updateData.expectedOutput === null ? { expectedOutput: Prisma.DbNull } : {}),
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
