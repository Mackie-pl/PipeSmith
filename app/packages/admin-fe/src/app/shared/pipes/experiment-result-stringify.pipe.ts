import { Pipe, type PipeTransform } from '@angular/core';

@Pipe({
	name: 'appExperimentResultStringify',
})
export class ExperimentResultStringifyPipe implements PipeTransform {
	transform(value: unknown): string {
		let str = '';
		if (!value) return '-';
		if (typeof value === 'string') str = value;
		else if (typeof value === 'number') str = value.toString();
		else if (typeof value === 'boolean') str = value.toString();
		else if (typeof value === 'object') {
			if (
				'text' in value &&
				typeof value.text === 'string' &&
				Object.keys(value).length === 1
			)
				str = value.text;
		}

		str = str.replaceAll('\n', '⏎');
		str = str.replaceAll('\t', '⇥');
		// str = str.replaceAll(' ', ' ');
		return str;
	}
}
