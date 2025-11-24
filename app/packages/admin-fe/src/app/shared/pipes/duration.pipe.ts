import { Pipe, type PipeTransform } from '@angular/core';

@Pipe({
	name: 'duration',
})
export class DurationPipe implements PipeTransform {
	transform(value: number | undefined | null): string {
		if (value) {
			if (value < 1000) return 'less than 1s';
			const seconds = Math.floor(value / 1000);
			const intervals: { [key: string]: number } = {
				year: 31536000,
				month: 2592000,
				week: 604800,
				day: 86400,
				hour: 3600,
				minute: 60,
				second: 1,
			};
			let counter;
			for (const i in intervals) {
				counter = Math.floor(seconds / intervals[i]);
				if (counter > 0)
					if (counter === 1) {
						return counter + ' ' + i;
					} else {
						return counter + ' ' + i + 's';
					}
			}
		}
		return '';
	}
}
