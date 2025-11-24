import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	resource,
	Signal,
	signal,
} from '@angular/core';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { ScenariosService } from '@admin/pages/scenarios/scenarios.service';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { PipelinesService } from '@admin/pages/pipelines/pipelines.service';
import { NzCascaderComponent, NzCascaderOption } from 'ng-zorro-antd/cascader';
import { DateAgoPipe } from '@admin/shared/pipes/date-ago.pipe';
import { NzTypographyModule } from 'ng-zorro-antd/typography';
import { ExperimentsConnector } from '../experiments.connector';
import { Router } from '@angular/router';
import { pipelineVersionCascaderHelper } from './pipeline-version-cascader-helper';
import { Price } from '@admin/shared/components/price/price';

// TODO add named versions of pipelines

@Component({
	selector: 'app-new-experiment',
	imports: [
		NzStepsModule,
		FormsModule,
		NzFormModule,
		NzInputModule,
		NzButtonModule,
		NzRadioModule,
		NzSelectModule,
		NzInputNumberModule,
		NzCascaderComponent,
		DateAgoPipe,
		NzTypographyModule,
		Price,
	],
	templateUrl: './new-experiment.component.html',
	styleUrl: './new-experiment.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewExperimentComponent {
	priceResource = resource({
		params: () => {
			const scenarioId = this.scenario()?.id;
			const pipelineVersionId = this.pipelineVersion()?.at(-1);
			if (!scenarioId || !pipelineVersionId) return undefined;
			return {
				scenarioId,
				pipelineVersionId: Number(pipelineVersionId),
			};
		},
		loader: async ({ params }) => {
			const res = await this.experimentsConnector.getPrice(params, true);
			return res;
		},
	});

	scenariosService = inject(ScenariosService);
	router = inject(Router);

	// get pipelineId from queryParams
	passedPipelineVersionId = input(undefined, {
		alias: 'pipelineVersionId',
		transform: (value: string | undefined) =>
			value === undefined ? undefined : Number(value),
	});

	scenarios = resource({
		loader: async () => {
			const scenarios =
				await this.scenariosService.getScenariosWithExampleCount();
			return scenarios.map((scenario) => ({
				id: scenario.id,
				exampleCount: scenario._count.examples,
				nameWithExampleCount: `${scenario.name} (${scenario._count.examples} example${scenario._count.examples === 1 ? '' : 's'})`,
			}));
		},
	});

	pipelinesService = inject(PipelinesService);

	pipelines = resource({
		loader: async () => {
			const pipelines =
				await this.pipelinesService.getPipelinesWithVersions();
			return pipelines;
		},
	});

	pipelineOptions: Signal<NzCascaderOption[]> = computed(() => {
		return pipelineVersionCascaderHelper(this.pipelines.value()?.items);
	});

	experimentsConnector = inject(ExperimentsConnector);

	currentStep = signal(0);

	// Basics
	name = signal('');
	description = signal('');

	// Data
	scenario = signal<{ id: number; exampleCount: number } | null>(null);
	exampleSelectorType = signal<'all' | 'random'>('all');
	exampleSelectorRandomCount = signal<number>(1);

	// Pipeline
	pipelineVersion = signal<(number | string)[] | null>(null);

	constructor() {
		effect(() => {
			const passedPipelineId = this.passedPipelineVersionId();
			console.log(passedPipelineId, typeof passedPipelineId);
			if (passedPipelineId === undefined) return;
			const options = this.pipelineOptions();
			let value: number[] | null = null;
			for (const option of options) {
				if (!option.children) {
					if (option.value === passedPipelineId) {
						value = [option.value];
						break;
					}
				} else {
					for (const child of option.children) {
						if (!child.children) {
							if (child.value === passedPipelineId) {
								value = [option.value, child.value];
							}
						} else {
							for (const grandChild of child.children) {
								if (grandChild.value === passedPipelineId) {
									value = [
										option.value,
										child.value,
										grandChild.value,
									];
								}
							}
						}
					}
				}
			}
			this.pipelineVersion.set(value);
		});
	}

	async saveExperiment(runNow: boolean) {
		const scenarioId = this.scenario()?.id;
		if (!scenarioId) return;
		const pipelineVersionId = this.pipelineVersion()?.at(-1);
		if (pipelineVersionId === undefined) return;
		// console.log(runNow, this.pipelineVersion());
		const pipelineId = this.pipelines
			.value()
			?.items.find((pipeline) =>
				pipeline.versions.find((v) => v.id === pipelineVersionId),
			)?.id;
		if (!pipelineId) return;
		const newExperiment = await this.experimentsConnector.addNewExperiment(
			this.name(),
			scenarioId,
			pipelineId,
			Number(pipelineVersionId),
			runNow,
		);
		this.router.navigate(['experiments', newExperiment.id]);
	}
}
