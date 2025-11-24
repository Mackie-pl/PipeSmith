import {
	Directive,
	inject,
	input,
	OnInit,
	OnDestroy,
	effect,
	DestroyRef,
} from '@angular/core';
import { NgModel } from '@angular/forms';
import { PreferencesService } from '../services/preferences.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Directive({
	selector: '[appRadioGroupPref]',
})
export class RadioGroupPrefDirective implements OnInit {
	prefKey = input.required<string>({ alias: 'appRadioGroupPref' });
	defaultValue = input<any>();

	private preferencesService = inject(PreferencesService);
	private ngModel = inject(NgModel, { optional: true });
	private destroyRef = inject(DestroyRef);

	ngOnInit() {
		if (!this.ngModel) {
			console.warn(
				'RadioGroupPrefDirective requires ngModel to work properly'
			);
			return;
		}

		// Load initial value from localStorage immediately
		this.loadFromPreferences();

		// Listen to model changes and save to preferences
		// Skip the first emission to avoid saving the initial loaded value
		let isFirstEmission = true;
		this.ngModel.valueChanges
			?.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((value) => {
				if (isFirstEmission) {
					isFirstEmission = false;
					return;
				}
				if (value !== undefined && value !== null) {
					this.preferencesService.set(this.prefKey(), value);
				}
			});
	}

	private loadFromPreferences() {
		const savedValue = this.preferencesService.get(
			this.prefKey(),
			this.defaultValue()
		);
		console.log('savedValue', savedValue);
		if (savedValue !== null && this.ngModel) {
			// Use setTimeout to ensure the component is fully initialized
			setTimeout(() => {
				this.ngModel!.control.setValue(savedValue, {
					emitEvent: false,
				});
			});
		}
	}
}
