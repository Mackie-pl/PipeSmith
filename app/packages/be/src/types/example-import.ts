import Papa from 'papaparse';

export type ImportFormat = 'csv' | 'json' | 'jsonl';
export type ImportValue =
	| string
	| number
	| boolean
	| null
	| ImportValue[]
	| { [key: string]: ImportValue };
export interface ExampleImportOptions {
	format?: ImportFormat;
	firstRowAsHeader?: boolean;
	separator?: string;
	quoteChar?: string;
	/** JSON Pointers: empty string selects the document/record itself. */
	recordsPath?: string;
	inputPath?: string;
	/** null explicitly skips ground truth. */
	outputPath?: string | null;
	outputType?: 'auto' | 'STRING' | 'JSON' | 'ENUM';
	inputColumn?: number;
	outputColumn?: number;
	/** Legacy CSV mapping, in column order. */
	mapping?: { isInput: boolean; fieldName: string }[];
}

export interface ImportedExample {
	inputData: string | { [key: string]: ImportValue };
	expectedOutput?: ImportValue;
	expectedOutputType: 'STRING' | 'JSON' | 'ENUM';
}

export const pointerSegment = (key: string) =>
	key.replace(/~/g, '~0').replace(/\//g, '~1');
const isObject = (value: unknown): value is Record<string, ImportValue> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

export function atPointer(value: unknown, pointer: string): unknown {
	if (pointer === '') return value;
	if (!pointer.startsWith('/') || /~(?![01])/u.test(pointer)) {
		throw new Error(
			'Use a JSON Pointer such as /data/examples or /input (blank selects the whole value).',
		);
	}
	for (const segment of pointer.slice(1).split('/')) {
		const key = segment.replace(/~1/g, '/').replace(/~0/g, '~');
		if (
			value === null ||
			typeof value !== 'object' ||
			!Object.hasOwn(value, key)
		)
			return undefined;
		value = (value as Record<string, unknown>)[key];
	}
	return value;
}

/** Finds arrays in wrapper objects, without confusing arrays inside records for datasets. */
export function recordArrayPaths(
	value: unknown,
	path = '',
	depth = 0,
): string[] {
	if (Array.isArray(value)) return [path];
	if (!isObject(value) || depth >= 8) return [];
	return Object.entries(value).flatMap(([key, child]) =>
		recordArrayPaths(child, `${path}/${pointerSegment(key)}`, depth + 1),
	);
}

export function recordFieldPaths(rows: unknown[]): string[] {
	const paths = new Set<string>();
	const visit = (value: unknown, path: string, depth: number) => {
		if (!isObject(value) || depth >= 6 || paths.size >= 300) return;
		for (const [key, child] of Object.entries(value)) {
			const childPath = `${path}/${pointerSegment(key)}`;
			paths.add(childPath);
			visit(child, childPath, depth + 1);
		}
	};
	rows.slice(0, 50).forEach((row) => visit(row, '', 0));
	return [...paths];
}

export function jsonRecords(document: unknown, recordsPath: string): unknown[] {
	const rows = atPointer(document, recordsPath);
	if (!Array.isArray(rows))
		throw new Error('The records path must select an array of examples.');
	return rows;
}

export function suggestJsonOptions(
	document: unknown,
	recordsPath?: string,
): ExampleImportOptions {
	const paths = recordArrayPaths(document);
	const selected =
		recordsPath ??
		paths.find((path) =>
			/\/(examples|data|records|items|dataset)$/.test(path),
		) ??
		paths[0] ??
		'';
	const rows = jsonRecords(document, selected);
	const find = (names: string[]) =>
		names
			.map((name) => `/${name}`)
			.find((path) =>
				rows.some((row) => atPointer(row, path) !== undefined),
			);
	return {
		format: 'json',
		recordsPath: selected,
		inputPath:
			find(['inputData', 'input', 'prompt', 'question', 'text']) ?? '',
		outputPath:
			find([
				'expectedOutput',
				'expected_output',
				'output',
				'answer',
				'response',
				'label',
			]) ?? null,
		outputType: 'auto',
	};
}

export function detectImportFormat(text: string, filename = ''): ImportFormat {
	if (/\.jsonl$/i.test(filename)) return 'jsonl';
	if (/\.json$/i.test(filename)) return 'json';
	if (/\.csv$/i.test(filename)) return 'csv';
	return /^[\[{]/.test(text.trimStart()) ? 'json' : 'csv';
}

export function parseJsonDocument(text: string): unknown {
	try {
		return JSON.parse(text.replace(/^\uFEFF/, ''));
	} catch {
		throw new Error(
			'Invalid JSON. Check for missing quotes, brackets or trailing commas.',
		);
	}
}

export function csvRows(
	text: string,
	options: ExampleImportOptions = {},
): string[][] {
	const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
		skipEmptyLines: 'greedy',
		delimiter: options.separator || '',
		quoteChar: options.quoteChar || '"',
	});
	const error = result.errors.find(
		(error) => error.code !== 'UndetectableDelimiter',
	);
	if (error)
		throw new Error(
			`Invalid CSV${error.row === undefined ? '' : ` at row ${error.row + 1}`}: ${error.message}`,
		);
	return result.data;
}

function example(
	input: unknown,
	output: unknown,
	options: ExampleImportOptions,
	index: number,
): ImportedExample {
	if (typeof input !== 'string' && !isObject(input)) {
		throw new Error(
			`Row ${index + 1}: input must be text or a JSON object. Select an object containing any arrays.`,
		);
	}
	const type =
		options.outputType && options.outputType !== 'auto'
			? options.outputType
			: typeof output === 'string' || output === undefined
				? 'STRING'
				: 'JSON';
	if (
		(type === 'STRING' || type === 'ENUM') &&
		output != null &&
		typeof output !== 'string'
	) {
		throw new Error(
			`Row ${index + 1}: expected output is not text. Choose Auto or JSON to preserve structured values.`,
		);
	}
	return {
		inputData: input,
		expectedOutput: output as ImportValue | undefined,
		expectedOutputType: type,
	};
}

export function parseExampleImport(
	text: string,
	options: ExampleImportOptions = {},
	filename = '',
): ImportedExample[] {
	if (!text.trim())
		throw new Error('Choose a non-empty file or paste data to import.');
	const format = options.format ?? detectImportFormat(text, filename);
	let examples: ImportedExample[];
	if (format === 'csv') {
		const raw = csvRows(text, options);
		const rows = options.firstRowAsHeader === false ? raw : raw.slice(1);
		const width = raw[0]?.length ?? 0;
		examples = rows.map((row, index) => {
			if (row.length !== width)
				throw new Error(
					`Row ${index + 1}: expected ${width} CSV columns, found ${row.length}.`,
				);
			let input: unknown;
			let output: unknown;
			if (options.mapping) {
				if (row.length !== options.mapping.length)
					throw new Error(
						`Row ${index + 1}: CSV mapping must cover all columns.`,
					);
				input = Object.fromEntries(
					options.mapping.flatMap((m, i) =>
						m.isInput ? [[m.fieldName, row[i]]] : [],
					),
				);
				const outputs = options.mapping.flatMap((m, i) =>
					!m.isInput ? [[m.fieldName, row[i]]] : [],
				);
				output =
					outputs.length === 1 && !outputs[0][0]
						? outputs[0][1]
						: Object.fromEntries(outputs);
			} else {
				const inputColumn = options.inputColumn ?? 0;
				const outputColumn = options.outputColumn ?? 1;
				if (
					!Number.isInteger(inputColumn) ||
					inputColumn < 0 ||
					inputColumn >= width ||
					!Number.isInteger(outputColumn) ||
					outputColumn < -1 ||
					outputColumn >= width
				) {
					throw new Error(
						'Select valid input and expected output columns.',
					);
				}
				input = row[inputColumn];
				output = outputColumn === -1 ? undefined : row[outputColumn];
			}
			if (options.outputType === 'JSON' && typeof output === 'string') {
				try {
					output = JSON.parse(output);
				} catch {
					throw new Error(
						`Row ${index + 1}: expected output is not valid JSON.`,
					);
				}
			}
			return example(input, output, options, index);
		});
	} else {
		const document =
			format === 'jsonl'
				? text.split(/\r?\n/).flatMap((line, i) => {
						if (!line.trim()) return [];
						try {
							return [JSON.parse(line)];
						} catch {
							throw new Error(`Invalid JSON on line ${i + 1}.`);
						}
					})
				: parseJsonDocument(text);
		const config = {
			...suggestJsonOptions(document, options.recordsPath),
			...options,
		};
		const rows = jsonRecords(document, config.recordsPath ?? '');
		examples = rows.map((row, index) => {
			const input = atPointer(row, config.inputPath ?? '');
			const output =
				config.outputPath == null
					? undefined
					: atPointer(row, config.outputPath);
			if (input === undefined)
				throw new Error(
					`Row ${index + 1}: input path ${config.inputPath} is missing.`,
				);
			if (config.outputPath != null && output === undefined)
				throw new Error(
					`Row ${index + 1}: output path ${config.outputPath} is missing. Select another field or skip expected output.`,
				);
			return example(input, output, config, index);
		});
	}
	if (!examples.length)
		throw new Error(
			'No examples found. Check the records path or CSV header setting.',
		);
	return examples;
}
