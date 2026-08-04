import { Component, computed, effect, inject, signal } from '@angular/core';
import { NZ_MODAL_DATA, NzModalRef } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { ModelSelection } from '@admin/types/types';
import type { OutputSchema } from '@be/types/output-schema';
import { Config, SampleSourceMode } from './config/config';
import { ReviewSchema } from './review-schema/review-schema';

export interface ModalData {
	scenarioId: number;
	scenarioName: string;
	scenarioDescription: string | null;
	currentSchema: OutputSchema | null;
}

@Component({
	selector: 'app-output-schema-ai-creator',
	imports: [NzStepsModule, NzAlertModule, Config, ReviewSchema],
	templateUrl: './output-schema-ai-creator.html',
	styleUrl: './output-schema-ai-creator.scss',
	host: { '[class.loading]': 'this.nzModalRef.getConfig().nzOkLoading' },
})
export class OutputSchemaAiCreator {
	readonly nzModalData: ModalData = inject(NZ_MODAL_DATA);
	nzModalRef = inject(NzModalRef);

	currentStep = signal(0);

	model = signal<ModelSelection>('null');
	sourceMode = signal<SampleSourceMode>('RAW');
	rawSample = signal('');
	typeboxSource = signal('');
	selectedExampleIds = signal<number[]>([]);
	instructions = signal('');

	derivedSchema = signal<OutputSchema | null>(null);
	repaired = signal(false);
	convertedLocally = signal(false);
	errorText = signal<string | null>(null);

	/**
	 * TypeBox definitions are converted locally when they are self-contained, so a
	 * model is only a fallback there - but it is mandatory for the other sources.
	 */
	modelRequired = computed(() => this.sourceMode() !== 'TYPEBOX');

	constructor() {
		effect(() => {
			let isDisabled = false;
			if (this.currentStep() === 0) {
				let hasSample: boolean;
				switch (this.sourceMode()) {
					case 'RAW':
						hasSample = this.rawSample().trim().length > 0;
						break;
					case 'EXAMPLES':
						hasSample = this.selectedExampleIds().length > 0;
						break;
					case 'TYPEBOX':
						hasSample = this.typeboxSource().trim().length > 0;
						break;
				}
				isDisabled =
					!hasSample || (this.modelRequired() && this.model() === 'null');
			}
			this.nzModalRef.updateConfig({ nzOkDisabled: isDisabled });
		});

		// The OK button doubles as "Generate" / "Convert" depending on the source.
		effect(() => {
			if (this.currentStep() !== 0) return;
			this.nzModalRef.updateConfig({
				nzOkText: this.modelRequired() ? 'Generate' : 'Convert',
			});
		});
	}
}
