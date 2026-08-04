/**
 * The Form tab is an alternative view of the buffer the raw JSON tab edits, so
 * opening it must not change what would be saved: `schema -> fields -> schema`
 * has to return what it was given, including the keys the form has no editor
 * for. A real scenario schema (see `@be/types/events-schema.fixture`) is the
 * fixture, because that is where the shapes that break this come from - nullable
 * objects, arrays of objects, formats, integers.
 */

import { asOutputSchema } from '@be/types/output-schema-sanitize';
import type { OutputSchemaObject } from '@be/types/output-schema';
import { extractionJsonSchema } from '@be/types/events-schema.fixture';
import { fieldsToSchema, schemaToFields } from './schema-fields';

const scenarioSchema = () =>
	asOutputSchema(extractionJsonSchema()) as OutputSchemaObject;

const roundTrip = (schema: OutputSchemaObject): OutputSchemaObject => {
	const { fields, carriedRootKeys } = schemaToFields(schema);
	return fieldsToSchema(fields, carriedRootKeys);
};

describe('config Form tab: schema <-> fields', () => {
	test('returns a real scenario schema unchanged', () => {
		const schema = scenarioSchema();

		expect(roundTrip(schema)).toEqual(schema);
	});

	test('keeps root keys it has no editor for', () => {
		// `additionalProperties` is editable on a *field*, and filtering the root
		// by that same list used to drop it from the root object itself.
		const schema = {
			type: 'object',
			description: 'the whole answer',
			additionalProperties: false,
			properties: { a: { type: 'string' } },
			required: ['a'],
		} as OutputSchemaObject;

		expect(roundTrip(schema)).toEqual(schema);
	});

	test('keeps constraints, formats, enums and nullability per field', () => {
		const schema = {
			type: 'object',
			properties: {
				when: { type: 'string', format: 'date', nullable: true },
				count: { type: 'integer', min: 0, max: 10 },
				score: { type: 'number', min: 0.5 },
				note: { type: 'string', minLength: 1, maxLength: 20, pattern: '^x' },
				tags: {
					type: 'array',
					items: { type: 'string' },
					minItems: 1,
					maxItems: 5,
					uniqueItems: true,
				},
				mood: { type: 'string', enum: ['good', 'bad'] },
			},
			required: ['when', 'count'],
		} as unknown as OutputSchemaObject;

		expect(roundTrip(schema)).toEqual(schema);
	});

	test('keeps nested objects and arrays of objects intact', () => {
		const schema = scenarioSchema();
		const events = roundTrip(schema).properties?.['events'];

		// `events[].age` is a nullable object of nullable integers - the shape
		// that was read as a string end to end.
		expect(events).toEqual(schema.properties!['events']!);
	});

	test('a field keeps its description', () => {
		const schema = scenarioSchema();
		const event = (roundTrip(schema).properties!['events'] as never as {
			items: OutputSchemaObject;
		}).items;

		expect(event.properties!['age']!.description).toContain('"4+"->min:4');
	});

	test('drops nothing when the root has no required fields', () => {
		const schema = {
			type: 'object',
			properties: { a: { type: 'string' } },
		} as OutputSchemaObject;

		expect(JSON.parse(JSON.stringify(roundTrip(schema)))).toEqual({
			type: 'object',
			properties: { a: { type: 'string' } },
		});
	});

	test('a field with no name is left out rather than emitted as ""', () => {
		const { fields } = schemaToFields({
			type: 'object',
			properties: { a: { type: 'string' } },
		} as OutputSchemaObject);
		fields.push({ name: '', type: 'string' });

		expect(Object.keys(fieldsToSchema(fields).properties ?? {})).toEqual([
			'a',
		]);
	});
});
