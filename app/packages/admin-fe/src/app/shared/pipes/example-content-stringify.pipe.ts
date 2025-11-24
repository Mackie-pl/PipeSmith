import { Pipe, type PipeTransform } from '@angular/core';
import type { JsonObject, JsonValue } from '@prisma/runtime/library';

@Pipe({
	name: 'appExampleContentStringify',
})
export class ExampleContentStringifyPipe implements PipeTransform {
	transform(value: JsonValue | undefined): string {
		if (value && typeof value === 'object') {
			if ('text' in value && typeof value['text'] === 'string') {
				return value['text'];
			}
		}
		console.log(value);
		return JSON.stringify(value);
	}
}
