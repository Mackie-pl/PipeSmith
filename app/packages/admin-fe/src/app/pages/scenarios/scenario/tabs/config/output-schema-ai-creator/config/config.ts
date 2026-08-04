import { ModelSelector } from '@admin/shared/components/model-selector/model-selector';
import { ModelSelection } from '@admin/types/types';
import { ExamplesConnector } from '@admin/pages/scenarios/scenario/tabs/examples/examples.connector';
import { Component, computed, inject, input, model, resource } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzListModule } from 'ng-zorro-antd/list';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSpinModule } from 'ng-zorro-antd/spin';

export type SampleSourceMode = 'RAW' | 'EXAMPLES' | 'TYPEBOX';

/** How many examples we offer to pick from. */
const EXAMPLES_PAGE_SIZE = 50;

@Component({
	selector: 'app-config',
	imports: [
		FormsModule,
		ModelSelector,
		NzAlertModule,
		NzCheckboxModule,
		NzFormModule,
		NzInputModule,
		NzListModule,
		NzRadioModule,
		NzSpinModule,
	],
	templateUrl: './config.html',
	styleUrl: './config.scss',
})
export class Config {
	scenarioId = input.required<number>();

	model = model<ModelSelection>('null');
	sourceMode = model<SampleSourceMode>('RAW');
	rawSample = model('');
	typeboxSource = model('');
	selectedExampleIds = model<number[]>([]);
	instructions = model('');

	/** For TypeBox the model is only a fallback for definitions we cannot resolve. */
	modelRequired = computed(() => this.sourceMode() !== 'TYPEBOX');

	private readonly examplesConnector = inject(ExamplesConnector);

	examples = resource({
		params: () =>
			this.sourceMode() === 'EXAMPLES'
				? { scenarioId: this.scenarioId() }
				: undefined,
		loader: ({ params }) =>
			this.examplesConnector.getExampleItems(
				params.scenarioId,
				0,
				EXAMPLES_PAGE_SIZE,
			),
	});

	/** Only examples that actually have an expected output can seed a schema. */
	usableExamples = computed(() =>
		(this.examples.value() ?? []).filter((e) => e.expectedOutput !== null),
	);

	isSelected(id: number) {
		return this.selectedExampleIds().includes(id);
	}

	toggleExample(id: number, checked: boolean) {
		this.selectedExampleIds.update((ids) =>
			checked ? [...ids, id] : ids.filter((i) => i !== id),
		);
	}

	preview(value: unknown) {
		const text = typeof value === 'string' ? value : JSON.stringify(value);
		return text.length > 140 ? `${text.slice(0, 140)}…` : text;
	}
}
