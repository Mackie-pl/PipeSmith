import { Directive, forwardRef } from '@angular/core';
import {
	AbstractControl,
	NG_VALIDATORS,
	ValidationErrors,
	Validator,
} from '@angular/forms';

@Directive({
	selector: '[appPromptTemplate]',
	providers: [
		{
			provide: NG_VALIDATORS,
			// useExisting: PromptTemplateDirective,
			useExisting: forwardRef(() => PromptTemplateDirective),
			multi: true,
		},
	],
})
export class PromptTemplateDirective implements Validator {
	validate(control: AbstractControl): ValidationErrors | null {
		// prompt template should have 1 or more {{...}} input slots, with 0 return warning
		const value = control.value;
		if (!value) return null;
		const inputSlots = value.match(/\{\{[^}]*\}\}/g) || [];
		console.log('input slots...', inputSlots);
		if (inputSlots.length === 0) {
			return {
				warning: true,
				zeroInputSlots:
					'Prompt template should have at least one input slot',
			};
		}
		return null;
	}
}
