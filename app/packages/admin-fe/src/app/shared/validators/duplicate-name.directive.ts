import { Directive, forwardRef, input } from '@angular/core';
import {
	AbstractControl,
	NG_VALIDATORS,
	ValidationErrors,
	Validator,
} from '@angular/forms';

@Directive({
	selector: '[appDuplicateName]',
	providers: [
		{
			provide: NG_VALIDATORS,
			useExisting: forwardRef(() => DuplicateNameDirective),
			multi: true,
		},
	],
})
export class DuplicateNameDirective implements Validator {
	appDuplicateName = input<string[] | { name: string }[]>();
	validate(control: AbstractControl): ValidationErrors | null {
		const value = control.value;
		if (!value) return null;
		const names = this.appDuplicateName();
		if (!names?.length) return null;
		const namesStr = names.map((n) => (typeof n === 'string' ? n : n.name));
		if (namesStr.includes(value.trim())) {
			return {
				duplicate: 'Name already exists',
			};
		}
		return null;
	}
}
