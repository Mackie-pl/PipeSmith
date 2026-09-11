import type { JsonObject } from '@prisma/runtime/library';

export function parseInputContent(content: string, type: 'text' | 'json'): string | JsonObject {
	if (type === 'text') return content;
	let value: unknown;
	try {
		value = JSON.parse(content);
	} catch {
		throw new Error('Enter valid JSON using double quotes for field names and strings.');
	}
	if (value === null || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('Enter a JSON object with named fields. Put arrays inside a field, such as {"results": []}.');
	}
	return value as JsonObject;
}
