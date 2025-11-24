import { Pipe, type PipeTransform } from '@angular/core';
import { DiffMatchPatch } from 'diff-match-patch-typescript';
@Pipe({
	name: 'appDiff',
})
export class DiffPipe implements PipeTransform {
	transform(value: string, toCompare: string): string {
		if (value === toCompare) return value;
		const dmp = new DiffMatchPatch();
		const diff = dmp.diff_main(value, toCompare);
		console.log(
			'diff 0',
			value,
			toCompare,
			value.length,
			toCompare.length,
			diff,
		);
		dmp.diff_cleanupSemantic(diff);
		const matchSubAdd = diff.reduce(
			(acc, x) => {
				if (x[0] === 0) acc.match += x[1].length;
				else if (x[0] === -1) acc.sub += x[1].length;
				else if (x[0] === 1) acc.add += x[1].length;
				return acc;
			},
			{ match: 0, sub: 0, add: 0 },
		);
		console.log('diff 1', value, toCompare, diff, matchSubAdd);
		const badMatchRatio = Math.max(
			matchSubAdd.sub / value.length,

			matchSubAdd.add / value.length,
		);
		console.log('diff', diff, badMatchRatio);
		if (badMatchRatio <= 0.25) return dmp.diff_prettyHtml(diff);
		return `<span class="error">${value}</span>`;
	}
}
