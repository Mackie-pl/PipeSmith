/**
 * The mapping between a scenario's schema plus an example's saved value, and the
 * rows the expected-output form edits.
 *
 * Same reason as the schema form's `schema-fields`: this is the part that has to
 * be exactly right - the form is an alternative view of the JSON the other tab
 * shows, and a value that survives one must survive the other - and testing it
 * through the component would mean loading every ng-zorro control.
 */

import type { JsonObject, JsonValue } from '@prisma/runtime/library';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import { controlKindOf, type ControlKind } from './control-kind';

/** One property of the object being edited, with everything the row needs. */
export interface ValueField {
	name: string;
	/** The raw schema node this field was built from. */
	schema: OutputSchema;
	kind: ControlKind;
	description?: string;
	/** Listed in the schema's `required`, so it has to be present. */
	required: boolean;
	/** The schema allows `null` as a value. */
	nullable: boolean;
	value: JsonValue | undefined;
	controlName: string;
	/** Schema of a single element, for `array` fields. */
	itemsSchema?: OutputSchema;
	/** Set when this field is an object, so the template can nest a form. */
	objectSchema?: OutputSchemaObject;
	/** Set when this field is an array *of objects*, same purpose. */
	itemsObjectSchema?: OutputSchemaObject;
	/** Kept aside while the value is null, so toggling back restores it. */
	stash?: JsonValue;
}

/** Unique-per-nesting-level control name, so nested forms don't collide. */
export const controlNameFor = (
	path: string,
	name: string,
	suffix: string | number = '',
): string =>
	`${path}_${name}${suffix === '' ? '' : `_${suffix}`}`.replace(/[.\s]/g, '_');

export const defaultValueFor = (
	schema: OutputSchema,
	depth = 0,
): JsonValue => {
	if ('enum' in schema && schema.enum?.length) {
		return schema.enum[0] ?? null;
	}
	switch (schema.type) {
		case 'string':
			return '';
		case 'number':
		case 'integer':
			return 0;
		case 'boolean':
			return false;
		case 'array':
			return [];
		case 'object': {
			// seed the same required defaults the nested form displays, so an
			// untouched nested object still serializes to what is shown
			const properties = schema.properties || {};
			const required = schema.required || [];
			if (depth >= 10) return {};
			return required.reduce((acc, key) => {
				const property = properties[key];
				if (property) {
					acc[key] = property.nullable
						? null
						: defaultValueFor(property, depth + 1);
				}
				return acc;
			}, {} as JsonObject);
		}
		default:
			return null;
	}
};

export interface ValueFields {
	fields: ValueField[];
	/**
	 * Keys of the saved value the schema says nothing about, so they survive a
	 * pass through this form. Examples outlive the schemas that produced them -
	 * dropping a key the user cannot even see here would be silent data loss.
	 */
	carriedKeys: JsonObject;
}

export const schemaToValueFields = (
	schema: OutputSchemaObject | null | undefined,
	outputJSON: JsonObject | null | undefined,
	path = '',
): ValueFields => {
	if (!schema) return { fields: [], carriedKeys: {} };

	const schemaProps: Record<string, OutputSchema> = schema.properties || {};
	const schemaRequired = schema.required || [];

	const carriedKeys = Object.fromEntries(
		Object.entries(outputJSON ?? {}).filter(
			([key]) => !(key in schemaProps),
		),
	);

	const fields = Object.entries(schemaProps).map(([key, value]) => {
		const required = schemaRequired.includes(key);
		const nullable = value.nullable === true;
		let current: JsonValue | undefined = undefined;
		if (outputJSON && key in outputJSON) {
			current = outputJSON[key] as JsonValue;
		} else if (required) {
			// A required nullable field still has to be *there*; null is the
			// honest starting point for one, rather than an invented "".
			current = nullable ? null : defaultValueFor(value);
		}
		const items = value.type === 'array' ? value.items : undefined;
		return {
			name: key,
			schema: value,
			kind: controlKindOf(value),
			description: value.description,
			required,
			nullable,
			value: current,
			controlName: controlNameFor(path, key),
			itemsSchema: items,
			objectSchema: value.type === 'object' ? value : undefined,
			itemsObjectSchema: items?.type === 'object' ? items : undefined,
		} satisfies ValueField;
	});

	return { fields, carriedKeys };
};

export const valueFieldsToJson = (
	fields: ValueField[],
	carriedKeys: JsonObject = {},
): JsonObject =>
	fields.reduce(
		(acc, field) => {
			// `value` already holds the nested object/array built by the child
			// component, so there is nothing to recurse into here
			if (field.value !== undefined) {
				acc[field.name] = field.value;
			}
			return acc;
		},
		{ ...carriedKeys } as JsonObject,
	);
