import { ValidationErrorCode } from '@admin/pages/experiments/experiment/types';
import {
	ChangeDetectionStrategy,
	Component,
	effect,
	inject,
	input,
	signal,
} from '@angular/core';
import type { ValidateError } from '@be/modules/experiments/execution/types/error.types';
import { NzIconModule, NzIconService } from 'ng-zorro-antd/icon';

const errorIconMap: Partial<Record<ValidationErrorCode, string>> = {
	[ValidationErrorCode.WHITESPACE_MISMATCH]: 'white-space',
	[ValidationErrorCode.NEWLINE_MISMATCH]: 'new-line',
	[ValidationErrorCode.VALUE_MISMATCH]: 'not-equal',
	[ValidationErrorCode.DIFF_MISMATCH]: 'swap',
	[ValidationErrorCode.CASE_MISMATCH]: 'letter-case',
	[ValidationErrorCode.TYPE_MISMATCH]: 'type-mismatch',
} as const;

// const errorCharsMap: Partial<Record<ValidationErrorCode, string>> = {
// 	[ValidationErrorCode.WHITESPACE_MISMATCH]: '≠',
// } as const;

@Component({
	selector: 'app-problem-tag',
	imports: [NzIconModule],
	template: `@if (loaded()) {
		<nz-icon nzType="problem-tag:{{ error().code }}" />
	}`,
	styleUrl: './problem-tag.component.scss',
	host: {
		'[title]': 'error().message',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProblemTagComponent {
	error = input.required<ValidateError>();
	loaded = signal(false);

	iconService = inject(NzIconService);

	constructor() {
		effect(async () => {
			const code = this.error()?.code;
			if (!this.isValidationErrorCode(code)) return;
			const iconFileName = errorIconMap[code];
			if (!iconFileName) return;
			console.log('iconFileName', iconFileName);
			const icon = await import(`./icons/${iconFileName}.svg`);
			console.log('icon', icon.default);
			this.iconService.addIconLiteral(
				'problem-tag:' + code,
				icon.default,
			);
			this.loaded.set(true);
		});
	}

	private isValidationErrorCode(type: string): type is ValidationErrorCode {
		return Object.values(ValidationErrorCode).includes(
			type as ValidationErrorCode,
		);
	}
}
