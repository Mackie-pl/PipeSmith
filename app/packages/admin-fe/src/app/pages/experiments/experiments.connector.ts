import { Injectable, inject, signal } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { Experiments } from '@be/modules/experiments';
import { randomId } from '@admin/shared/utils/helpers';
import { EdenConfigService } from '@admin/shared/eden.config';
import { HandlerType } from '../pipelines/pipeline/builder/rete/types';
@Injectable({
	providedIn: 'root',
})
export class ExperimentsConnector {
	wsEvBus = signal<
		{
			type: string;
			runId: number;
			time: number;
			id: string;
			runStepId: number;
			handlerType: HandlerType;
		}[]
	>([]);

	edenConfig = inject(EdenConfigService);

	be = treaty<Experiments>(this.edenConfig.baseUrl, this.edenConfig.config);
	constructor() {
		const wsUrl = this.edenConfig.wsUrl;
		const ws = new WebSocket(`${wsUrl}/experiments/ws/broadcast`);

		ws.onopen = () => console.log('WS connected');

		ws.onmessage = (e) => {
			try {
				const event = JSON.parse(e.data);
				// Filter for a specific runId if you want app-wise for now:
				if ('runId' in event) {
					const evId = randomId(10);
					this.wsEvBus.update((x) =>
						[...x, { ...event, id: evId }].slice(-100),
					);
					// console.log('Run event:', event);
					switch (event.type) {
						case 'run:created':
						case 'run:running':
						case 'run:completed':
						case 'run:failed':
						case 'run:canceled':
							// console.log('Run event:', event);
							break;
						case 'step:running':
						case 'step:completed':
						case 'step:failed':
							// console.log('Step event:', event);
							break;
					}
				} else {
					console.log('Unknown WS event:', event);
				}
			} catch (_err) {
				console.warn('Non-JSON message', e.data);
			}
		};
		// this.be.experiments.ws
		// 	.subscribe({
		// 		headers: {},
		// 	})
		// 	.subscribe((x) => {
		// 		console.log(x);
		// 	});
	}

	async getExperiments() {
		const response = await this.be.experiments.get();
		if (!response.data) {
			throw new Error('Failed to fetch experiments');
		}
		return response.data;
	}

	async getExperimentsWithRuns() {
		const response = await this.be.experiments['with-runs'].get();
		if (!response.data) {
			throw new Error('Failed to fetch experiments with runs');
		}
		return response.data;
	}

	async getExperimentsWithLastRun() {
		const response = await this.be.experiments['with-last-run'].get();
		if (!response.data) {
			throw new Error('Failed to fetch experiments with last run');
		}
		return response.data;
	}

	async getExperiment(id: number) {
		const response = await this.be.experiments({ id }).get();
		if (!response.data) {
			throw new Error('Failed to fetch experiment');
		}
		return response.data.data;
	}

	async addNewExperiment(
		name: string,
		scenarioId: number,
		pipelineId: number,
		pipelineVersionId: number,
		runNow: boolean,
	) {
		const endpoint = runNow
			? this.be.experiments['create-and-run']
			: this.be.experiments;
		const response = await endpoint.post({
			name,
			scenario: { connect: { id: scenarioId } },
			pipeline: { connect: { id: pipelineId } },
			pipelineVersion: { connect: { id: pipelineVersionId } },
		});
		if (!response.data) {
			throw new Error('Failed to add new experiment');
		}
		return response.data.experiment;
	}

	async deleteExperiment(id: number) {
		const response = await this.be.experiments({ id }).delete();
		if (!response.data) {
			throw new Error('Failed to delete experiment');
		}
		return response.data;
	}

	async deleteAllRuns(experimentId: number) {
		const response = await this.be.experiments.runs
			.all({ experimentId })
			.delete();
		if (!response.data) {
			throw new Error('Failed to delete all runs');
		}
		return response.data;
	}

	async runExperiment(id: number) {
		const response = await this.be.experiments({ id }).run.post();
		if (!response.data) {
			throw new Error('Failed to run experiment');
		}
		return response.data;
	}

	async cancelRun(runId: number) {
		const response = await this.be.experiments
			.runs({ runId })
			.cancel.post();
		if (!response.data) {
			throw new Error('Failed to cancel run');
		}
		return response.data;
	}

	async getRunDetails(runId: number, selectedExamplesArr?: number[]) {
		const selectedExamples = selectedExamplesArr?.join(',') || undefined;
		const response = await this.be.experiments
			.runs({ runId })
			.details.get({ query: { selectedExamples } });
		if (!response.data) {
			throw new Error('Failed to fetch run');
		}
		return response.data;
	}

	async deleteRun(runId: number) {
		const response = await this.be.experiments.runs({ runId }).delete();
		if (!response.data) {
			throw new Error('Failed to delete run');
		}
		return response.data;
	}

	async runWithNewVersion(
		experimentId: number,
		start = false,
		name?: string,
	) {
		const response = await this.be
			.experiments({ id: experimentId })
			['run-with-new-pipeline-version'].post({ start, name });
		if (!response.data) {
			throw new Error('Failed to run experiment with new version');
		}
		return response.data.data;
	}

	/**
	 * Every run of a scenario with its cost and whatever quality scores were
	 * published onto it. Runs nobody scored come back with `metrics: null` —
	 * the Compare tab shows them rather than hiding them, because a run that
	 * cost money and was never judged is worth noticing.
	 */
	async getScoredRuns(scenarioId?: number) {
		const response = await this.be.experiments.scored.get({
			// Omitted entirely for the comparisons index, which groups every
			// scenario's runs from a single request.
			query: scenarioId === undefined ? {} : { scenarioId },
		});
		if (!response.data) {
			throw new Error('Failed to fetch scored runs');
		}
		return response.data.runs;
	}

	/**
	 * Run this dataset against another model, named by its catalog slug.
	 *
	 * One backend call on purpose: it pins the model if needed, retargets the
	 * pipeline's LLM step, mints a version and starts the run. Splitting that
	 * across the client would mean reimplementing relation-connects, the
	 * whole-graph step PUT and cost-profile conversion here.
	 */
	async runWithModel(params: { scenarioId: number; modelName: string }) {
		const response = await this.be.experiments['run-with-model'].post(
			params,
			// Bad slugs are the common case; shown in the modal, not as a toast.
			{ headers: { 'skip-errors': '500' } },
		);
		if (!response.data) {
			const error = response.error?.value as { message?: string } | undefined;
			throw new Error(error?.message ?? 'Failed to start the run');
		}
		return response.data;
	}

	/** Step counts for a run in flight — what the Compare tab polls while it
	 *  waits for a new model's point to appear. */
	async getRunStatus(runId: number) {
		const response = await this.be.experiments.runs({ runId }).status.get();
		if (!response.data) {
			throw new Error('Failed to fetch run status');
		}
		return response.data;
	}

	async getRunResults(runId: number, page = 1) {
		const response = await this.be.experiments.runs({ runId }).results.get({ query: { page, pageSize: 20 } });
		if (!response.data) throw new Error('Failed to fetch run outputs');
		return response.data;
	}

	async getPrice(
		params: {
			scenarioId: number;
			pipelineVersionId: number;
			experimentId?: number;
		},
		skipErrors?: boolean,
	) {
		const response = await this.be.experiments['run-cost'].get({
			query: params,
			headers: {
				'skip-errors': skipErrors ? '400' : '',
			},
		});
		if (!response.data) {
			throw new Error('Failed to fetch price');
		}
		return response.data;
	}
}

export type RunDetails = Awaited<
	ReturnType<ExperimentsConnector['getRunDetails']>
>;

export type SingleExperiment = Awaited<
	ReturnType<ExperimentsConnector['getExperiment']>
>;

export type SingleExperimentRun = NonNullable<SingleExperiment>['runs'][number];

export type ScoredRun = Awaited<
	ReturnType<ExperimentsConnector['getScoredRuns']>
>[number];
