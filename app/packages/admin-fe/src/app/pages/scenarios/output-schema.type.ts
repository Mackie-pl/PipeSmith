import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import type { JsonValue } from '@prisma/runtime/library';

export const schemaFieldTypes: OutputSchema['type'][] = [
	'string',
	'number',
	'integer',
	'boolean',
	'object',
	'array',
];

export type OutputSchemaType = (typeof schemaFieldTypes)[number];

// export interface OutputSchemaBase {
// 	type: OutputSchemaType;
// }

// export interface OutputSchemaNumber extends OutputSchemaBase {
// 	type: 'number';
// 	min?: number;
// 	max?: number;
// }

// export interface OutputSchemaString extends OutputSchemaBase {
// 	type: 'string';
// 	maxLength?: number;
// 	minLength?: number;
// }

// export interface OutputSchemaBoolean extends OutputSchemaBase {
// 	type: 'boolean';
// }

// export interface OutputSchemaObject extends OutputSchemaBase {
// 	type: 'object';
// 	properties: Record<string, OutputSchema>;
// 	required?: string[];
// }

export function isOutputSchemaObject(
	schema: unknown,
): schema is OutputSchemaObject {
	return (
		!!schema &&
		typeof schema === 'object' &&
		'type' in schema &&
		schema.type === 'object' &&
		'properties' in schema
	);
}

export function isOutputSchema(schema: unknown): schema is OutputSchema {
	return (
		!!schema &&
		typeof schema === 'object' &&
		'type' in schema &&
		typeof schema.type === 'string' &&
		schemaFieldTypes.includes(schema.type as OutputSchema['type'])
	);
}

/**
 * Accepts `unknown` rather than `OutputSchema`, like `isOutputSchema` above.
 *
 * The backend now returns `expectedOutputSchema` as stored instead of
 * substituting null for anything unparseable, so callers legitimately hold a
 * raw JSON value here. Narrowing the input type would only push a cast to every
 * call site, which is exactly what a type guard exists to avoid.
 */
export function isEnum(
	schema: unknown,
): schema is { type: 'string'; enum: string[] } {
	return (
		!!schema &&
		typeof schema === 'object' &&
		!Array.isArray(schema) &&
		'enum' in schema
	);
}

export function isString(
	schema: OutputSchema | undefined | null,
): schema is { type: 'string'; maxLength?: number } {
	if (!schema) return false;
	return schema.type === 'string';
}

export function isObject(
	schema: OutputSchema | undefined | null,
): schema is { type: 'object'; properties: Record<string, OutputSchema> } {
	if (!schema) return false;
	return schema.type === 'object';
}

// export interface OutputSchemaArray extends OutputSchemaBase {
// 	type: 'array';
// 	items: OutputSchema;
// }

// export interface OutputSchemaEnum extends OutputSchemaBase {
// 	type: 'enum';
// 	enum: string[]; // The allowed values
// }

// export type FEOutputSchema =
// 	| OutputSchemaNumber
// 	| OutputSchemaString
// 	| OutputSchemaBoolean
// 	| OutputSchemaObject
// 	| OutputSchemaArray
// 	| OutputSchemaEnum;

export interface Field {
	name: string;
	type: OutputSchema['type'];
	min?: number;
	max?: number;
	properties?: Record<string, OutputSchema>;
	/** Whether this field is listed in its *parent's* `required` array. */
	required?: boolean;
	/**
	 * Whether the value may be `null`. Orthogonal to `required`: a required
	 * nullable field must be present but may hold nothing.
	 */
	nullable?: boolean;
	/** Names of this field's own children that are required (objects only). */
	requiredKeys?: string[];
	items?: OutputSchema;
	value?: JsonValue;
	/** Stable schema handed to the nested form for an `object` field. */
	schemaObj?: OutputSchemaObject;
	/** Stable schema handed to the nested form for an `array` of objects. */
	itemsSchemaObj?: OutputSchemaObject;
	enum?: (string | number | boolean | null)[];
	/** Values kept aside while "Allowed values" is switched off, so it restores. */
	enumStash?: (string | number | boolean | null)[];
	maxLength?: number;
	minLength?: number;
	description?: string;
	/**
	 * Type-specific validation keys (`min`, `maxLength`, `format`, `minItems`, …)
	 * edited through the field's details panel. Keys absent from this record are
	 * absent from the emitted schema.
	 */
	constraints?: Record<string, unknown>;
	/**
	 * Keys of the loaded schema the form has no editor for (`format`, `pattern`,
	 * `minItems`, …). Kept verbatim so opening the Form tab does not quietly
	 * strip them.
	 */
	extras?: Record<string, unknown>;
	/** Type `extras` were read from; they are dropped once the type changes. */
	extrasType?: OutputSchema['type'];
}
