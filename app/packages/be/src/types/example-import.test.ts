import { describe, expect, test } from 'bun:test';
import {
	atPointer,
	parseExampleImport,
	recordArrayPaths,
	recordFieldPaths,
	suggestJsonOptions,
} from './example-import';

describe('example import', () => {
	const dataset = [
		{
			input: {
				town: 'Dopiewo',
				results: [
					{
						title: 'Biblioteka',
						confidence: 0.9,
						open: false,
						address: null,
					},
				],
			},
			output: { sources: [{ id: 'library', notes: '' }] },
		},
	];

	test('detects input/output and preserves nested dataset values', () => {
		expect(suggestJsonOptions(dataset)).toEqual({
			format: 'json',
			recordsPath: '',
			inputPath: '/input',
			outputPath: '/output',
			outputType: 'auto',
		});
		expect(parseExampleImport(JSON.stringify(dataset))).toEqual([
			{
				inputData: dataset[0].input,
				expectedOutput: dataset[0].output,
				expectedOutputType: 'JSON',
			},
		]);
		expect(recordArrayPaths(dataset)).toEqual(['']);
		expect(recordFieldPaths(dataset)).toContain('/input/results');
	});

	test('selects wrapped arrays and custom nested fields', () => {
		const document = {
			metadata: { tags: [] },
			data: {
				examples: [
					{ payload: { request: dataset[0].input, answer: false } },
				],
			},
		};
		expect(suggestJsonOptions(document).recordsPath).toBe('/data/examples');
		const rows = parseExampleImport(JSON.stringify(document), {
			recordsPath: '/data/examples',
			inputPath: '/payload/request',
			outputPath: '/payload/answer',
		});
		expect(rows[0].inputData).toEqual(dataset[0].input);
		expect(rows[0].expectedOutput).toBe(false);
	});

	test('preserves false, zero, empty strings, null and arrays as outputs', () => {
		const outputs = [false, 0, '', null, [], [1, 2]];
		const rows = parseExampleImport(
			JSON.stringify(outputs.map((output) => ({ input: 'x', output }))),
		);
		expect(rows.map((row) => row.expectedOutput)).toEqual(outputs);
	});

	test('allows whole records, input-only datasets and explicit output omission', () => {
		expect(parseExampleImport('[{"town":"Dopiewo"}]')[0].inputData).toEqual(
			{ town: 'Dopiewo' },
		);
		expect(
			parseExampleImport('[{"inputData":"hello"}]')[0].expectedOutput,
		).toBeUndefined();
		expect(
			parseExampleImport(JSON.stringify(dataset), { outputPath: null })[0]
				.expectedOutput,
		).toBeUndefined();
	});

	test('resolves escaped literal keys and never reads inherited properties', () => {
		expect(atPointer({ 'a/b': { '~x': 0 } }, '/a~1b/~0x')).toBe(0);
		expect(atPointer({}, '/constructor')).toBeUndefined();
		expect(() => atPointer({}, 'input')).toThrow('JSON Pointer');
		expect(() => atPointer({}, '/bad~2')).toThrow('JSON Pointer');
	});

	test('rejects malformed JSON, non-array roots, missing fields and incompatible types', () => {
		expect(() => parseExampleImport('{broken', { format: 'json' })).toThrow(
			'Invalid JSON',
		);
		expect(() => parseExampleImport('{}', { format: 'json' })).toThrow(
			'array',
		);
		expect(() => parseExampleImport('[]', { format: 'json' })).toThrow(
			'No examples',
		);
		expect(() =>
			parseExampleImport('[{"input":"ok","output":0},{"other":1}]'),
		).toThrow('Row 2: input path');
		expect(() =>
			parseExampleImport(
				'[{"input":"ok","output":0},{"input":"no output"}]',
			),
		).toThrow('Row 2: output path');
		expect(() => parseExampleImport('[{"input":[]}]')).toThrow(
			'input must be text or a JSON object',
		);
		expect(() =>
			parseExampleImport(JSON.stringify(dataset), {
				outputType: 'STRING',
			}),
		).toThrow('not text');
	});

	test('retains CSV quoting, multiline text, headers and custom separators', () => {
		const csv = 'input;output\r\n"Zażółć; test\nnext line";"say ""yes"""';
		expect(parseExampleImport(csv, { separator: ';' })).toEqual([
			{
				inputData: 'Zażółć; test\nnext line',
				expectedOutput: 'say "yes"',
				expectedOutputType: 'STRING',
			},
		]);
		expect(
			parseExampleImport('first,answer\nsecond,result', {
				firstRowAsHeader: false,
			}),
		).toHaveLength(2);
	});

	test('maps CSV columns, supports input-only CSV and parses JSON output explicitly', () => {
		expect(
			parseExampleImport('answer,question\n0,hello', {
				inputColumn: 1,
				outputColumn: 0,
				outputType: 'JSON',
			})[0],
		).toEqual({
			inputData: 'hello',
			expectedOutput: 0,
			expectedOutputType: 'JSON',
		});
		expect(
			parseExampleImport('input\nhello', { outputColumn: -1 })[0]
				.expectedOutput,
		).toBeUndefined();
		expect(() =>
			parseExampleImport('input,output\nhello,nope', {
				outputType: 'JSON',
			}),
		).toThrow('Row 1');
		expect(() =>
			parseExampleImport('input,output\nhello,ok\nwrong'),
		).toThrow('Row 2');
	});

	test('honors legacy CSV field mappings and BOM', () => {
		const rows = parseExampleImport(
			'\uFEFFcity,text,out\nDopiewo,hello,yes',
			{
				mapping: [
					{ isInput: true, fieldName: 'city' },
					{ isInput: true, fieldName: 'text' },
					{ isInput: false, fieldName: '' },
				],
			},
		);
		expect(rows[0].inputData).toEqual({ city: 'Dopiewo', text: 'hello' });
		expect(rows[0].expectedOutput).toBe('yes');
	});
});
