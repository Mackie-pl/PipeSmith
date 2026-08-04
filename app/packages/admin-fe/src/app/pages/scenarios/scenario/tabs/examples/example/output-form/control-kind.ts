/**
 * Which editor a schema node gets, decided from the node alone.
 *
 * Split out of the control that renders it so the decision can be checked
 * without loading every ng-zorro widget the template pulls in - and because two
 * places ask the question: the control itself, and the form that decides whether
 * a field is a row or a nested card.
 */

import type { OutputSchema } from '@be/types/output-schema';

/**
 * `object` and `array` are structural - the form draws those itself and never
 * hands them to the value control.
 */
export type ControlKind =
	| 'enum'
	| 'date'
	| 'time'
	| 'datetime'
	| 'text'
	| 'textarea'
	| 'number'
	| 'integer'
	| 'boolean'
	| 'object'
	| 'array';

/** Longest `maxLength` still edited in a single-line input. */
const SINGLE_LINE_MAX = 60;

export function controlKindOf(schema: OutputSchema | undefined): ControlKind {
	if (!schema) return 'text';
	if ('enum' in schema && schema.enum?.length) return 'enum';
	switch (schema.type) {
		case 'string': {
			switch (schema.format) {
				case 'date':
					return 'date';
				case 'time':
					return 'time';
				case 'date-time':
					return 'datetime';
				case 'email':
				case 'uri':
				case 'uuid':
					return 'text';
			}
			// A length cap short enough to be a label, a code or an id reads better
			// on one line; anything open-ended is likely prose.
			return schema.maxLength !== undefined &&
				schema.maxLength <= SINGLE_LINE_MAX
				? 'text'
				: 'textarea';
		}
		case 'number':
			return 'number';
		case 'integer':
			return 'integer';
		case 'boolean':
			return 'boolean';
		case 'object':
			return 'object';
		case 'array':
			return 'array';
	}
	// Unreachable for a schema in the dialect, but a node that reached us
	// unnormalized has no `type` at all - a plain text box is a far better answer
	// there than a control that renders as nothing.
	return 'text';
}
