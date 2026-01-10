import { Component, effect, inject, signal } from '@angular/core';
import { NZ_MODAL_DATA, NzModalRef } from 'ng-zorro-antd/modal';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { Config } from './config/config';
import { ReviewPrompt } from './review-prompt/review-prompt';
import { Scenario } from '@admin/pages/scenarios/scenarios.service';
import { ExampleWithoutFiles } from '../examples.connector';
import { Mode } from './constants';
import { ModelSelection } from '@admin/types/types';
import { ReviewExamples } from './review-examples.ts/review-examples';

export interface ModalData {
	examplesCount: number;
	selectedExamples: number[];
	scenario: Scenario;
}

@Component({
	selector: 'app-example-ai-creator',
	imports: [NzStepsModule, Config, ReviewPrompt, ReviewExamples],
	templateUrl: './example-ai-creator.html',
	styleUrl: './example-ai-creator.scss',
	host: { '[class.loading]': 'this.nzModalRef.getConfig().nzOkLoading' },
})
export class ExampleAiCreator {
	// examplesCount = input<number>(5);
	// examplesCount = input<number>(5);

	readonly nzModalData: ModalData = inject(NZ_MODAL_DATA);

	existingExamplesUseMode = signal<Mode>(Mode.NONE);
	existingExamplesUseCount = signal<number>(3);
	strategy = signal('');
	newExamplesCount = signal<number>(20);
	model = signal<ModelSelection>('null');

	currentStep = signal<number>(0);
	existingExamples = signal<ExampleWithoutFiles[]>([]);
	newExamples = signal<{ input: unknown; expected_output: unknown }[]>([]);

	prompt = signal<string>('');

	nzModalRef = inject(NzModalRef);

	setDisabledNextStep(nzOkDisabled: boolean) {
		this.nzModalRef.updateConfig({ nzOkDisabled });
	}

	constructor() {
		effect(() => {
			let isDisabled = false;
			if (this.currentStep() === 0) {
				// Config Step
				isDisabled =
					this.strategy().length === 0 || this.model() === 'null';
			}
			//  else if (this.currentStep() === 1) {
			// 	// Review Prompt Step
			// 	isDisabled = this.strategy().length === 0;
			// }
			this.setDisabledNextStep(isDisabled);
		});
	}
}
