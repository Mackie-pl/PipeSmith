import { JsonValue } from '@prisma/runtime/library';

export const schemaFieldTypes = [
	'string',
	'number',
	'boolean',
	'object',
	'array',
];

export type OutputSchemaType = (typeof schemaFieldTypes)[number];

export interface OutputSchemaBase {
	type: OutputSchemaType;
}

export interface OutputSchemaNumber extends OutputSchemaBase {
	type: 'number';
	min?: number;
	max?: number;
}

export interface OutputSchemaString extends OutputSchemaBase {
	type: 'string';
}

export interface OutputSchemaBoolean extends OutputSchemaBase {
	type: 'boolean';
}

export interface OutputSchemaObject extends OutputSchemaBase {
	type: 'object';
	properties: Record<string, OutputSchema>;
	required?: string[];
}

export function isOutputSchemaObject(
	schema: unknown
): schema is OutputSchemaObject {
	return (
		!!schema &&
		typeof schema === 'object' &&
		'type' in schema &&
		schema.type === 'object'
	);
}

export interface OutputSchemaArray extends OutputSchemaBase {
	type: 'array';
	items: OutputSchema;
}

export type OutputSchema =
	| OutputSchemaNumber
	| OutputSchemaString
	| OutputSchemaBoolean
	| OutputSchemaObject
	| OutputSchemaArray;

export interface Field {
	name: string;
	type: OutputSchemaType;
	min?: number;
	max?: number;
	properties?: Record<string, OutputSchema>;
	required?: boolean;
	items?: OutputSchema;
	value?: JsonValue;
	schemaObj?: OutputSchemaObject;
}
