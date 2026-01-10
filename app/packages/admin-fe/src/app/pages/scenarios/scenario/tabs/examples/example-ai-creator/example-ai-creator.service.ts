import { Injectable } from '@angular/core';
import { inject } from '@angular/core';
import { Scenario } from '@admin/pages/scenarios/scenarios.service';
import { NzModalService } from 'ng-zorro-antd/modal';
import { ExampleAiCreator, ModalData } from './example-ai-creator';
import { Mode } from './constants';
import { ExamplesConnector, ExampleWithoutFiles } from '../examples.connector';
import { notEmpty } from '@be/helpers';
import { ModelSelection } from '@admin/types/types';

@Injectable({ providedIn: 'root' })
export class ExampleAiCreatorService {
	modal = inject(NzModalService);
	exampleConnector = inject(ExamplesConnector);
	instance: ExampleAiCreator | null = null;

	createExamplesWithAI(scenario: Scenario, selectedExamples: number[]) {
		let resolveFn: (value: number | undefined) => void;
		const promise = new Promise<number | undefined>((resolve) => {
			resolveFn = resolve;
		});
		console.log('createExamplesWithAI', scenario, selectedExamples);
		const modal = this.modal.create<ExampleAiCreator, ModalData>({
			nzTitle: 'Create new examples with AI',
			nzContent: ExampleAiCreator,
			nzWidth: 720,
			nzOkText: 'Next',
			nzOnOk: async (m) => {
				console.log('Current step:', m.currentStep());
				if (m.currentStep() === 0) {
					const mode = m.existingExamplesUseMode();
					const count = m.existingExamplesUseCount();

					modal.updateConfig({
						nzOkLoading: true,
					});
					const existingExamples = await this.getExistingExamples(
						scenario,
						mode,
						count,
						selectedExamples,
					);
					modal.updateConfig({
						nzOkLoading: false,
					});
					this.instance?.existingExamples.set(existingExamples);

					m.currentStep.update((s) => s + 1);
				} else if (m.currentStep() === 1) {
					// 	const result = m.getResult.bind(m)();
					modal.updateConfig({
						nzOkLoading: true,
					});
					console.log('Generating new examples...', new Date());
					const newExamples = await this.getNewExamplesFromAI(
						scenario,
						m.prompt(),
						m.newExamplesCount(),
						m.model(),
					);
					this.instance?.newExamples.set(newExamples);
					console.log('Generation finished.', new Date());
					modal.updateConfig({
						nzOkLoading: false,
						nzOkText: 'Finish',
					});
					m.currentStep.update((s) => s + 1);
				} else {
					console.log(
						'Adding new examples to scenario...',
						new Date(),
					);
					modal.updateConfig({
						nzOkLoading: true,
					});
					const added =
						await this.exampleConnector.addNewExampleItems(
							scenario,
							this.instance!.newExamples(),
						);
					resolveFn(added.data?.items);
					return true;
				}
				return false;
			},
			// nzViewContainerRef: this.viewContainerRef,
			nzData: {
				scenario: scenario,
				examplesCount: scenario.examplesCount,
				selectedExamples,
			},
		});
		this.instance = modal.getContentComponent();
		// instance.examplesCount(scenario.examples.length);
		return promise;
	}

	private async getExistingExamples(
		scenario: Scenario,
		mode: Mode,
		count: number,
		selection: number[],
	): Promise<ExampleWithoutFiles[]> {
		console.log('getExamples', mode, count, selection);
		switch (mode) {
			case Mode.NONE:
				return [];
			case Mode.ALL:
				return this.exampleConnector.getExampleItems(scenario);
			case Mode.LAST:
				return this.exampleConnector.getExampleItems(
					scenario,
					0,
					count,
				);
			case Mode.SELECTED:
				return (
					await Promise.all(
						selection.map((id) =>
							this.exampleConnector.getExample(id),
						),
					)
				).filter(notEmpty);
			case Mode.RANDOM:
				return (
					(
						await this.exampleConnector.getRandomExampleItems(
							scenario,
							count,
						)
					).data?.items || []
				);
		}
		return [];
	}

	private async getNewExamplesFromAI(
		scenario: Scenario,
		prompt: string,
		newExamplesCount: number,
		modelSelection: ModelSelection,
	): Promise<{ input: unknown; expected_output: unknown }[]> {
		const result = await this.exampleConnector.generateExamples(
			scenario,
			prompt,
			newExamplesCount,
			modelSelection,
		);
		console.log('AI generation result:', result.data?.test_cases);
		return result.data?.test_cases || [];
	}
}
