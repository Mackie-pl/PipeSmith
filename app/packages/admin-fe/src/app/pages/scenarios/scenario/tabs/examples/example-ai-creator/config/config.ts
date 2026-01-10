import { ModelSelector } from '@admin/shared/components/model-selector/model-selector';
import { ModelSelection } from '@admin/types/types';
import { Component, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSelectModule } from 'ng-zorro-antd/select';

@Component({
	selector: 'app-config',
	imports: [
		NzFormModule,
		NzSelectModule,
		NzInputNumberModule,
		FormsModule,
		NzInputModule,
		ModelSelector,
		NzAlertModule,
	],
	templateUrl: './config.html',
	styleUrl: './config.scss',
})
export class Config {
	existingExamplesCount = input<number>(5);
	selectedExamples = input<number[]>([]);

	existingExamplesUseMode = model<
		'none' | 'all' | 'last' | 'selected' | 'random'
	>('none');
	existingExamplesUseCount = model<number>(3);
	strategy = model('');
	newExamplesCount = model<number>(20);
	model = model<ModelSelection>('null');

	disabled = output<boolean>();

	constructor() {
		// effect(() => {
		// 	let isDisabled = false;
		// 	if !
		// 	this.disabled.emit(isDisabled);
		// });
	}
}
