import { Injectable } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { EvaluationScenarios } from '@be/modules/scenarios';
import type { ScenarioInputUpdate } from '@prismabox/Scenario';
import { ExampleObj } from '@admin/models/example.model';
import { EdenConfigService } from '@admin/shared/eden.config';
import { inject } from '@angular/core';
import { BeError, ModelSelection } from '@admin/types/types';

@Injectable({ providedIn: 'root' })
export class ScenariosService {
	edenConfig = inject(EdenConfigService);

	be = treaty<EvaluationScenarios>(
		this.edenConfig.baseUrl,
		this.edenConfig.config,
	);

	async getScenarios() {
		const response = await this.be.scenarios.get();
		if (!response.data) {
			throw new Error('Failed to fetch evaluation scenarios');
		}
		return response.data;
	}

	async getScenariosWithExampleCount() {
		const response = await this.be.scenarios['with-example-count'].get();
		if (!response.data) {
			throw new Error(
				'Failed to fetch evaluation scenarios with example count',
			);
		}
		return response.data;
	}

	// get scenario with last 5 examples
	async getScenariosWithExamples() {
		const response = await this.be.scenarios['with-examples'].get();
		if (!response.data) {
			throw new Error(
				'Failed to fetch evaluation scenarios with examples',
			);
		}
		return response.data.data.map((scenario) => {
			return {
				...scenario,
				examples: scenario.examples.map((example) =>
					Object.assign(new ExampleObj(example), example),
				),
			};
		});
	}

	async getScenario(id: string, skipErrors?: number[]) {
		const response = await this.be.scenarios
			.item({ id })
			.get({ headers: { 'skip-errors': skipErrors?.join(',') } });
		if (!response.data) {
			throw new BeError(
				response.status,
				response.error?.value ?? 'Unknown error',
			);
		}
		return response.data.item;
	}

	async getScenarioWithExamples(id: string, skipErrors?: number[]) {
		const response = await this.be.scenarios['item-with-examples']({
			id,
		}).get({ headers: { 'skip-errors': skipErrors?.join(',') } });
		if (!response.data) {
			throw new BeError(
				response.status,
				response.error?.value ?? 'Unknown error',
			);
		}
		return response.data.item;
	}
	addNewScenario(name: string) {
		return this.be.scenarios.post({ name });
	}

	updateScenario(
		id: string | number,
		data: typeof ScenarioInputUpdate.static & { id?: number },
	) {
		return this.be.scenarios.item({ id }).put(data);
	}

	async deriveOutputSchema(params: {
		scenarioId: number;
		modelSelection: ModelSelection;
		rawSample?: string;
		typeboxSource?: string;
		exampleIds?: number[];
		instructions?: string;
	}) {
		if (params.modelSelection === 'null') {
			throw new Error('Model selection is required');
		}
		const response = await this.be.scenarios['derive-output-schema'].post(
			{
				scenarioId: params.scenarioId,
				modelId: params.modelSelection.modelId,
				variantId: params.modelSelection.variantId,
				modelName: params.modelSelection.modelName,
				rawSample: params.rawSample,
				typeboxSource: params.typeboxSource,
				exampleIds: params.exampleIds,
				instructions: params.instructions,
			},
			// Rendered inline in the modal instead of as a global toast.
			{ headers: { 'skip-errors': '500' } },
		);
		if (!response.data) {
			throw new BeError(
				response.status,
				response.error?.value ?? 'Unknown error',
			);
		}
		return response.data;
	}
}

export type Scenario = Awaited<ReturnType<ScenariosService['getScenario']>>;
export type ScenarioWithExamples = Awaited<
	ReturnType<ScenariosService['getScenariosWithExamples']>
>[number];
