import type {
	OutputSchema,
	OutputSchemaObject,
} from '@be/modules/examples/model';
import { JsonValue } from '@prisma/runtime/library';

export const schemaFieldTypes: OutputSchema['type'][] = [
	'string',
	'number',
	'boolean',
	'object',
	'array',
	'enum',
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
		schema.type === 'object'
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
	enum?: string[];
	maxLength?: number;
	minLength?: number;
}
