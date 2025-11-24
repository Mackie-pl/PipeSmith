import { Pipe, type PipeTransform } from '@angular/core';

@Pipe({
	name: 'appCost',
})
export class CostPipe implements PipeTransform {
	// transform number of nanodolars into smth like 0.0004$
	transform(value: number | bigint | undefined | null): unknown {
		if (!value || Number(value) === 0) return 'was FREE';
		const valueNumber = Number(value);
		return `${valueNumber / 1e9}$`;
	}
}
