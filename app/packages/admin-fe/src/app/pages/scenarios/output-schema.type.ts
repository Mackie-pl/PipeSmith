import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import { JsonValue } from '@prisma/runtime/library';

export const schemaFieldTypes: OutputSchema['type'][] = [
	'string',
	'number',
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

export function isEnum(
	schema: OutputSchema | undefined | null,
): schema is { type: 'string'; enum: string[] } {
	if (!schema) return false;
	return 'enum' in schema;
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
	required?: boolean;
	items?: OutputSchema;
	value?: JsonValue;
	schemaObj?: OutputSchemaObject;
	enum?: (string | number | boolean | null)[];
	maxLength?: number;
	minLength?: number;
}
