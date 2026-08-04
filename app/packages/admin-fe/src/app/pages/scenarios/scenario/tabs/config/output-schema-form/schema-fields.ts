/**
 * The mapping between an output schema and the rows the Form tab edits.
 *
 * Kept apart from the component because this is the part that has to be exactly
 * right: the Form tab is an alternative view of the same buffer the raw JSON tab
 * edits, so `schema -> fields -> schema` has to return what it was given, down
 * to the keys the form has no editor for. Testing that through the component
 * would mean loading every ng-zorro control the template uses.
 */

import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import { STRING_FORMATS } from '@be/types/output-schema-sanitize';
import type { Field } from '@admin/pages/scenarios/output-schema.type';

export type ConstraintKind = 'number' | 'text' | 'boolean' | 'select';

export interface ConstraintDef {
	key: string;
	label: string;
	kind: ConstraintKind;
	/** Written when the constraint is switched on. */
	initial: unknown;
	options?: readonly string[];
	/** Lower bound for the editor itself, not for the schema. */
	inputMin?: number;
}

const NUMERIC: ConstraintDef[] = [
	{ key: 'min', label: 'Min', kind: 'number', initial: 0 },
	{ key: 'max', label: 'Max', kind: 'number', initial: 100 },
];

/** What each type may constrain, mirroring `KEYS_BY_TYPE` minus structure. */
export const CONSTRAINTS: Record<OutputSchema['type'], ConstraintDef[]> = {
	string: [
		{
			key: 'minLength',
			label: 'Min length',
			kind: 'number',
			initial: 1,
			inputMin: 0,
		},
		{
			key: 'maxLength',
			label: 'Max length',
			kind: 'number',
			initial: 100,
			inputMin: 0,
		},
		{
			key: 'format',
			label: 'Format',
			kind: 'select',
			initial: STRING_FORMATS[0],
			options: STRING_FORMATS,
		},
		{ key: 'pattern', label: 'Pattern (regex)', kind: 'text', initial: '' },
	],
	number: NUMERIC,
	integer: NUMERIC,
	array: [
		{
			key: 'minItems',
			label: 'Min items',
			kind: 'number',
			initial: 1,
			inputMin: 0,
		},
		{
			key: 'maxItems',
			label: 'Max items',
			kind: 'number',
			initial: 10,
			inputMin: 0,
		},
		{
			key: 'uniqueItems',
			label: 'Unique items',
			kind: 'boolean',
			initial: true,
		},
	],
	object: [
		{
			key: 'additionalProperties',
			label: 'Allow extra fields',
			kind: 'boolean',
			initial: false,
		},
	],
	boolean: [],
};

/**
 * Schema keys this form has its own editor for. Everything else is carried
 * through untouched via `Field.extras`, so a JSON -> Form -> JSON round trip is
 * lossless for parts of the dialect the form does not (yet) expose.
 */
const EDITED_KEYS = new Set<string>([
	'type',
	'description',
	'enum',
	'nullable',
	'properties',
	'required',
	'items',
	...Object.values(CONSTRAINTS).flatMap((defs) => defs.map((def) => def.key)),
]);

const unmanagedKeys = (schema: object): Record<string, unknown> =>
	Object.fromEntries(
		Object.entries(schema).filter(([key]) => !EDITED_KEYS.has(key)),
	);

/**
 * What this form rewrites about the object at its *root*. Everything else there
 * - `description`, `additionalProperties`, `nullable` - has no root-level editor
 * and is carried through untouched; filtering the root by `EDITED_KEYS` instead
 * dropped those, because they are editable on a *field* and so appear in that
 * set.
 */
const ROOT_REWRITTEN_KEYS = new Set(['type', 'properties', 'required']);

export const carriedRootKeysOf = (
	schema: object,
): Record<string, unknown> =>
	Object.fromEntries(
		Object.entries(schema).filter(([key]) => !ROOT_REWRITTEN_KEYS.has(key)),
	);

export const constraintsFor = (type: OutputSchema['type']): ConstraintDef[] =>
	CONSTRAINTS[type] ?? [];

/** The stable schema handed to a nested form. */
export const branchSchema = (
	properties: Record<string, OutputSchema> | undefined,
	required: string[] | undefined,
): OutputSchemaObject => ({
	type: 'object',
	properties: properties ?? {},
	required: required ?? [],
});

export const blankSchema = (type: OutputSchema['type']): OutputSchema => {
	switch (type) {
		case 'object':
			return { type: 'object', properties: {}, required: [] };
		case 'array':
			return { type: 'array', items: { type: 'string' } };
		default:
			return { type } as OutputSchema;
	}
};

export const toField = (
	name: string,
	value: OutputSchema,
	parentRequired: string[],
): Field => {
	const properties =
		'properties' in value ? (value.properties ?? {}) : undefined;
	const requiredKeys =
		'required' in value && Array.isArray(value.required)
			? value.required
			: undefined;
	// Copied so editing the form never writes into the schema we were handed.
	const items =
		value.type === 'array'
			? ({ ...(value.items ?? { type: 'string' }) } as OutputSchema)
			: undefined;
	const objectItems =
		items?.type === 'object' ? (items as OutputSchemaObject) : undefined;

	const source = value as Record<string, unknown>;
	const constraints = Object.fromEntries(
		constraintsFor(value.type)
			.filter((def) => source[def.key] !== undefined)
			.map((def) => [def.key, source[def.key]]),
	);

	return {
		name,
		type: value.type,
		enum: 'enum' in value ? value.enum : undefined,
		nullable: value.nullable === true,
		description: value.description,
		constraints,
		extras: unmanagedKeys(value),
		extrasType: value.type,
		properties,
		requiredKeys,
		required: parentRequired.includes(name),
		items,
		// Handed to the nested form as-is. These have to keep the same reference
		// for the lifetime of the field, otherwise the child resets itself every
		// time anything on this level changes.
		schemaObj:
			value.type === 'object'
				? branchSchema(properties, requiredKeys)
				: undefined,
		itemsSchemaObj: objectItems
			? branchSchema(objectItems.properties, objectItems.required)
			: undefined,
	};
};

export interface SchemaFields {
	fields: Field[];
	/** Root-level keys this form does not edit, to be put back on the way out. */
	carriedRootKeys: Record<string, unknown>;
}

export const schemaToFields = (schema: OutputSchemaObject): SchemaFields => {
	const required = Array.isArray(schema.required) ? schema.required : [];
	return {
		carriedRootKeys: carriedRootKeysOf(schema),
		fields: Object.entries(schema.properties ?? {}).map(([name, value]) =>
			toField(name, value, required),
		),
	};
};

export const fieldsToSchema = (
	fields: Field[],
	carriedRootKeys: Record<string, unknown> = {},
): OutputSchemaObject => {
	const properties: Record<string, OutputSchema> = {};
	const required: string[] = [];

	fields.forEach((field) => {
		if (!field.name) return;

		let schemaField: OutputSchema;

		// Create type-specific schema objects
		switch (field.type) {
			case 'number':
			case 'integer':
				schemaField = { type: field.type };
				break;
			case 'object':
				schemaField = {
					type: 'object',
					properties: field.properties ?? {},
					...(field.requiredKeys?.length && {
						required: field.requiredKeys,
					}),
				};
				break;
			case 'array':
				schemaField = {
					type: 'array',
					items: field.items || { type: 'string' },
				};
				break;
			case 'string':
				schemaField = { type: 'string' };
				break;
			case 'boolean':
				schemaField = { type: 'boolean' };
				break;
			default:
				schemaField = { type: 'string' };
		}

		// Keys with no editor here. Dropped once the type changes, since
		// anything type-specific is meaningless on the new type.
		if (field.extrasType === field.type) {
			schemaField = { ...field.extras, ...schemaField };
		}
		Object.assign(
			schemaField,
			Object.fromEntries(
				Object.entries(field.constraints ?? {}).filter(
					([, value]) => value !== undefined && value !== null,
				),
			),
		);
		if (field.description) {
			schemaField.description = field.description;
		}
		if (field.nullable) {
			schemaField.nullable = true;
		}
		if (field.enum?.length) {
			schemaField.enum = field.enum;
		}

		properties[field.name] = schemaField;

		if (field.required) {
			required.push(field.name);
		}
	});

	return {
		...carriedRootKeys,
		type: 'object',
		properties,
		required: required.length > 0 ? required : undefined,
	};
};
