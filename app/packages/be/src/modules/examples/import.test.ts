import { beforeEach, expect, mock, test } from 'bun:test';

const schema = {
	type: 'object',
	properties: { sources: { type: 'array', items: { type: 'string' } } },
	required: ['sources'],
	additionalProperties: false,
};
let writes: any[] = [];
let outputSchema: unknown = schema;
mock.module('../../db/db', () => ({
	prisma: {
		scenario: {
			findUnique: async () => ({
				id: 1,
				expectedOutputType: 'JSON',
				expectedOutputSchema: outputSchema,
			}),
			findUniqueOrThrow: async () => ({
				expectedOutputSchema: outputSchema,
			}),
			update: async () => ({}),
		},
		example: {
			create: ({ data }: any) => {
				writes.push(data);
				return Promise.resolve({ id: writes.length });
			},
			aggregate: async () => ({
				_avg: {},
				_min: {},
				_max: {},
				_count: {},
			}),
		},
		$transaction: async (operations: Promise<unknown>[]) =>
			Promise.all(operations),
	},
}));
const { importExamples } = await import('./service');
const { evaluationExamples } = await import('./index');
beforeEach(() => {
	writes = [];
	outputSchema = schema;
});

test('JSON upload preserves structured inputs and validates outputs before saving', async () => {
	const input = {
		town: 'Dopiewo',
		results: [{ title: 'Biblioteka', active: false }],
	};
	const file = new File(
		[JSON.stringify([{ input, output: { sources: [] } }])],
		'dataset.json',
		{ type: '' },
	);
	const result = await importExamples({ scenarioId: 1, file });
	expect(result).toEqual({ items: { count: 1 }, exampleIds: [1] });
	expect(writes[0].inputData).toEqual(input);
	expect(writes[0].expectedOutput).toEqual({ sources: [] });
	expect(writes[0].inputDataCharsCount).toBe(JSON.stringify(input).length);
});

test('a later invalid reference or missing mapping prevents all writes', async () => {
	const text = JSON.stringify([
		{ input: 'first', output: { sources: [] } },
		{ input: 'second', output: { wrong: true } },
	]);
	await expect(importExamples({ scenarioId: 1, text })).rejects.toThrow(
		'Row 2',
	);
	expect(writes).toHaveLength(0);
	await expect(
		importExamples({
			scenarioId: 1,
			text,
			options: { inputPath: '/missing' },
		}),
	).rejects.toThrow('input path');
	expect(writes).toHaveLength(0);
});

test('pasted CSV honors header and separator options and stores text envelopes', async () => {
	outputSchema = null;
	await importExamples({
		scenarioId: 1,
		text: 'hello;yes\nworld;no',
		options: { firstRowAsHeader: false, separator: ';' },
	});
	expect(writes.map((row) => row.inputData)).toEqual([
		{ text: 'hello' },
		{ text: 'world' },
	]);
	expect(writes.map((row) => row.expectedOutput)).toEqual(['yes', 'no']);
});

test('ambiguous and empty import sources never save records', async () => {
	await expect(importExamples({ scenarioId: 1 })).rejects.toThrow(
		'exactly one',
	);
	await expect(importExamples({ scenarioId: 1, text: '' })).rejects.toThrow(
		'non-empty',
	);
	await expect(
		importExamples({
			scenarioId: 1,
			text: 'hello',
			file: new File(['a,b'], 'test.csv'),
		}),
	).rejects.toThrow('exactly one');
	expect(writes).toHaveLength(0);
});

test('HTTP import accepts multipart JSON files and JSON-body CSV text with mapping options', async () => {
	const form = new FormData();
	form.set('scenarioId', '1');
	form.set(
		'file',
		new File(
			[
				JSON.stringify({
					data: [
						{
							request: { town: 'Dopiewo' },
							answer: { sources: [] },
						},
					],
				}),
			],
			'dataset.json',
			{ type: 'application/json' },
		),
	);
	form.set(
		'options',
		JSON.stringify({
			format: 'json',
			recordsPath: '/data',
			inputPath: '/request',
			outputPath: '/answer',
		}),
	);
	const response = await evaluationExamples.handle(
		new Request('http://localhost/examples/import', {
			method: 'POST',
			body: form,
		}),
	);
	const body = await response.json();
	expect(response.status, JSON.stringify(body)).toBe(200);
	expect(body.items.count).toBe(1);
	expect(writes[0].inputData).toEqual({ town: 'Dopiewo' });
	outputSchema = null;
	const csv = await evaluationExamples.handle(
		new Request('http://localhost/examples/import', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				scenarioId: 1,
				text: 'question;answer\nhello;yes',
				options: { separator: ';' },
			}),
		}),
	);
	expect(csv.status, await csv.text()).toBe(200);
	expect(writes[1].expectedOutput).toBe('yes');
});
