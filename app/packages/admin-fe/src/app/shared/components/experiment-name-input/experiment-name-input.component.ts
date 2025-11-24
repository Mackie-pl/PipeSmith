import { DuplicateNameDirective } from '@admin/shared/validators/duplicate-name.directive';
import { Experiment } from '@admin/pages/pipelines/pipelines.service';
import {
	Component,
	computed,
	effect,
	input,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';

@Component({
	selector: 'app-experiment-name-input',
	imports: [
		FormsModule,
		NzButtonModule,
		NzInputModule,
		NzFormModule,
		DuplicateNameDirective,
	],
	templateUrl: './experiment-name-input.component.html',
	styleUrl: './experiment-name-input.component.scss',
})
export class ExperimentNameInputComponent {
	name = input<string>();
	nameChange = output<string>();

	recentVersion = input<string>();

	otherExperiments = input<Experiment[]>();

	valid = output<boolean>();

	clearedName = computed(() => {
		const name = this.name();
		console.log('clearedName', name);
		console.trace();
		if (!name) return '';
		const nameEndingParenthesis = name.match(/\s\(.*\)$/);
		if (!nameEndingParenthesis) return name;
		return name.replace(nameEndingParenthesis[0], '');
	});

	form = viewChild('form', {
		read: NgForm,
	});

	_name = signal<string>('');
	initialized = false;

	changeNameToUseDate() {
		this._name.set(
			`${this.clearedName()} (${new Date().toLocaleString()})`,
		);
	}

	changeNameToUseVersion() {
		this._name.set(`${this.clearedName()} (${this.recentVersion()})`);
	}

	constructor() {
		effect(() => {
			// on setting internal _name emit nameChange
			setTimeout(() => this.valid.emit(this.form()?.valid ?? false));
			if (this._name() === this.name()) return;
			this.nameChange.emit(this._name());
		});

		effect(() => {
			// on new name from parent set internal _name
			console.log('effect name', this.name());
			if (this.name() === untracked(this._name)) return;
			this.changeNameToUseVersion();
		});
	}
}
