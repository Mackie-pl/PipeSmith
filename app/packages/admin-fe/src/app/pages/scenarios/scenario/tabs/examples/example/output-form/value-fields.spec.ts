/**
 * The expected-output form and the raw JSON editor edit the same value, so a
 * value that survives one has to survive the other: no invented fields, no
 * dropped keys, and `null` kept as the value it is rather than collapsed into
 * "not set".
 *
 * The fixture is a real scenario schema (see `@be/types/events-schema.fixture`),
 * because the shapes that broke this - nullable integers, a nullable object, an
 * array of objects - come from schemas written that way.
 */

import type { JsonObject } from '@prisma/runtime/library';
import { asOutputSchema } from '@be/types/output-schema-sanitize';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import {
	extractionJsonSchema,
	validExtraction,
} from '@be/types/events-schema.fixture';
import { controlKindOf } from './control-kind';
import {
	defaultValueFor,
	schemaToValueFields,
	valueFieldsToJson,
} from './value-fields';

const scenarioSchema = () =>
	asOutputSchema(extractionJsonSchema()) as OutputSchemaObject;

/** The event object's schema, which is where the interesting fields live. */
const eventSchema = (): OutputSchemaObject =>
	(scenarioSchema().properties!['events'] as never as { items: OutputSchemaObject })
		.items;

const roundTrip = (
	schema: OutputSchemaObject,
	value: JsonObject | null,
): JsonObject => {
	const { fields, carriedKeys } = schemaToValueFields(schema, value);
	return valueFieldsToJson(fields, carriedKeys);
};

describe('example Form tab: schema + value <-> fields', () => {
	test('returns a saved value unchanged', () => {
		const value = validExtraction() as unknown as JsonObject;

		expect(roundTrip(scenarioSchema(), value)).toEqual(value);
	});

	test('keeps null as a value rather than dropping the key', () => {
		const event = validExtraction().events[1] as unknown as JsonObject;

		// `age: null` and `sub_slots: null` are answers, not absences.
		const result = roundTrip(eventSchema(), event);
		expect(result['age']).toBeNull();
		expect(result['sub_slots']).toBeNull();
		expect(Object.keys(result)).toEqual(Object.keys(event));
	});

	test('carries keys the schema says nothing about', () => {
		// Examples outlive the schemas that produced them; a key with no row in
		// the form still has to come back out.
		const value = {
			title: 'x',
			legacy_note: 'written before the schema changed',
		} as JsonObject;
		const schema = {
			type: 'object',
			properties: { title: { type: 'string' } },
		} as OutputSchemaObject;

		expect(roundTrip(schema, value)).toEqual(value);
	});

	test('does not invent values for fields that are merely optional', () => {
		const schema = {
			type: 'object',
			properties: {
				a: { type: 'string' },
				b: { type: 'integer' },
			},
			required: ['a'],
		} as OutputSchemaObject;

		// `a` is required and missing, so it gets a starting value; `b` is not,
		// and must stay absent rather than being saved as 0.
		expect(roundTrip(schema, {})).toEqual({ a: '' });
	});

	test('a required nullable field starts as null, not as an empty value', () => {
		const { fields } = schemaToValueFields(eventSchema(), {});
		const byName = Object.fromEntries(fields.map((f) => [f.name, f]));

		expect(byName['age']!.value).toBeNull();
		expect(byName['title']!.value).toBe('');
		expect(byName['tags']!.value).toEqual([]);
		expect(byName['is_noise']!.value).toBe(false);
	});

	test('reads nullability and requiredness off the schema', () => {
		const { fields } = schemaToValueFields(
			eventSchema(),
			validExtraction().events[0] as unknown as JsonObject,
		);
		const byName = Object.fromEntries(fields.map((f) => [f.name, f]));

		expect(byName['age']).toMatchObject({ nullable: true, required: true });
		expect(byName['title']).toMatchObject({
			nullable: false,
			required: true,
		});
		// The nested schema is handed to the child form, so `age: null` can be
		// given a value again without the schema being looked up twice.
		expect(byName['age']!.objectSchema?.type).toBe('object');
		expect(byName['sub_slots']!.itemsObjectSchema?.type).toBe('object');
	});

	test('a field carries the note written on its schema', () => {
		const { fields } = schemaToValueFields(eventSchema(), null);
		const age = fields.find((field) => field.name === 'age');

		expect(age?.description).toContain('"4+"->min:4');
	});

	test('picks a control from the schema node', () => {
		const event = eventSchema();
		const kindOf = (name: string) =>
			controlKindOf(event.properties![name] as OutputSchema);

		// An integer used to fall through to a text box, which is the same bug
		// the JSON editor had in schema form.
		expect(
			controlKindOf(
				(event.properties!['age'] as OutputSchemaObject).properties![
					'max'
				] as OutputSchema,
			),
		).toBe('integer');
		expect(kindOf('date_start')).toBe('date');
		expect(kindOf('is_noise')).toBe('boolean');
		expect(kindOf('tags')).toBe('array');
		expect(kindOf('price')).toBe('object');
		expect(kindOf('title')).toBe('textarea');
		expect(controlKindOf({ type: 'string', maxLength: 20 })).toBe('text');
		expect(controlKindOf({ type: 'string', enum: ['a'] } as OutputSchema)).toBe(
			'enum',
		);
		// A node that never went through normalization has no type at all.
		expect(controlKindOf({} as OutputSchema)).toBe('text');
		expect(controlKindOf(undefined)).toBe('text');
	});

	test('starting values match what each type can hold', () => {
		expect(defaultValueFor({ type: 'string' })).toBe('');
		expect(defaultValueFor({ type: 'integer' })).toBe(0);
		expect(defaultValueFor({ type: 'boolean' })).toBe(false);
		expect(defaultValueFor({ type: 'array', items: { type: 'string' } })).toEqual(
			[],
		);
		expect(
			defaultValueFor({ type: 'string', enum: ['a', 'b'] } as OutputSchema),
		).toBe('a');
		// Required children are seeded so an untouched nested object serializes
		// to exactly what the form shows.
		expect(
			defaultValueFor({
				type: 'object',
				properties: {
					a: { type: 'string' },
					b: { type: 'integer', nullable: true },
					c: { type: 'string' },
				},
				required: ['a', 'b'],
			} as OutputSchema),
		).toEqual({ a: '', b: null });
	});

	test('an empty schema produces no fields at all', () => {
		expect(schemaToValueFields(null, { a: 1 } as JsonObject)).toEqual({
			fields: [],
			carriedKeys: {},
		});
	});
});
