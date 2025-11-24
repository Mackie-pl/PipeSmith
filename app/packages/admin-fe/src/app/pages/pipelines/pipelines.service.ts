import { inject, Injectable } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { Pipelines } from '@be/modules/pipelines';
import { PipelinesModel } from '@be/modules/pipelines/model';
import { EdenConfigService } from '@admin/shared/eden.config';
import type {
	PipelineVersionError,
	PipelineVersionWarning,
} from '@prisma/index';
@Injectable({
	providedIn: 'root',
})
export class PipelinesService {
	edenConfig = inject(EdenConfigService);

	be = treaty<Pipelines>(this.edenConfig.baseUrl, this.edenConfig.config);

	async getPipelines() {
		const response = await this.be.pipelines.get();
		if (!response.data) {
			throw new Error('Failed to fetch pipelines');
		}
		return response.data;
	}

	async getPipelinesWithVersions() {
		const response = await this.be.pipelines['with-versions'].get();
		if (!response.data) {
			throw new Error('Failed to fetch pipelines');
		}
		return response.data;
	}

	async getPipeline(id: number) {
		const response = await this.be.pipelines({ id }).get();
		if (!response.data) {
			throw new Error('Failed to fetch pipeline');
		}
		return response.data;
	}

	async getExperiments(id: number) {
		const response = await this.be.pipelines({ id }).experiments.get();
		if (!response.data) {
			throw new Error('Failed to fetch experiments');
		}
		return response.data.data;
	}

	async getLastVersionForPipeline(id: number) {
		const response = await this.be.pipelines({ id })['last-version'].get();
		if (!response.data) {
			throw new Error('Failed to fetch pipeline versions');
		}
		console.log('AAAAA', response);
		return response.data.data;
	}

	async getSteps(id: number) {
		const response = await this.be.pipelines({ id }).steps.get();
		if (!response.data) {
			throw new Error('Failed to fetch steps');
		}
		return response.data;
	}

	async addNewPipeline(name: string) {
		const response = await this.be.pipelines.post({ name });
		if (!response.data) {
			throw new Error('Failed to add new pipeline');
		}
		return response.data;
	}

	async deletePipeline(id: number) {
		const response = await this.be.pipelines({ id }).delete();
		if (!response.data) {
			throw new Error('Failed to delete pipeline');
		}
		return response.data;
	}

	async updateSteps(
		id: number,
		steps: (typeof PipelinesModel.updateStepsBody.static)['steps'],
		versionType: 'major' | 'minor' | 'patch' = 'patch',
		errors: PipelineVersionError[] = [],
		warnings: PipelineVersionWarning[] = [],
	) {
		const response = await this.be
			.pipelines({ id })
			.steps.put({ steps, versionType, errors, warnings });
		if (!response.data) {
			throw new Error('Failed to update steps');
		}
		return response.data;
	}
}

// export type RunDetails = Awaited<
// 	ReturnType<ExperimentsConnector['getRunDetails']>
// >;

export type Pipeline = Awaited<
	ReturnType<PipelinesService['getPipeline']>
>['item'];

export type PipelineVersion = Awaited<
	ReturnType<PipelinesService['getLastVersionForPipeline']>
>;

export type Experiment = Awaited<
	ReturnType<PipelinesService['getExperiments']>
>[number];

export type Step = Awaited<
	ReturnType<PipelinesService['getSteps']>
>['data'][number];

export type PipelineWithVersions = Awaited<
	ReturnType<PipelinesService['getPipelinesWithVersions']>
>['items'][number];
