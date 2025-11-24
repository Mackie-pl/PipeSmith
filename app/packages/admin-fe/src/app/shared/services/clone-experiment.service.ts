import { CloneWithRecentPipelineVersionComponent } from '@admin/pages/experiments/experiment/modals/clone-with-recent-pipeline.version.component';
import { CloneConfirmType } from '@admin/pages/experiments/experiment/types';
import {
	ExperimentsConnector,
	SingleExperiment,
} from '@admin/pages/experiments/experiments.connector';
import { Injectable } from '@angular/core';
import { ModalButtonOptions } from 'ng-zorro-antd/modal';
import { NzModalService } from 'ng-zorro-antd/modal';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
	Experiment,
	Pipeline,
	PipelinesService,
} from '@admin/pages/pipelines/pipelines.service';
import {
	CloneModal,
	CloneModalComponent,
} from '@admin/types/component-interfaces';
import { RunModalComponent } from '@admin/pages/pipelines/pipeline/builder/run-modal/run-modal.component';

@Injectable({ providedIn: 'root' })
export class CloneExperimentService {
	modal = inject(NzModalService);
	router = inject(Router);
	experimentsConnector = inject(ExperimentsConnector);
	pipelineConnector = inject(PipelinesService);

	private resolve:
		| ((value: { createNew?: boolean } | undefined) => void)
		| undefined;

	async usePipeline(pipeline: Pipeline) {
		if (!pipeline) return;
		const promise = new Promise<{ createNew?: boolean } | undefined>(
			(resolve) => {
				this.resolve = resolve;
			},
		);
		const experiments = await this.experimentsConnector.getExperiments();
		const lastPipelineVer = pipeline.versions.at(0);
		this.showCloneModal(
			RunModalComponent,
			undefined,
			experiments.items,
			lastPipelineVer,
			pipeline.id,
		);
		return promise;
	}

	async cloneWithRecentPipelineVersion(
		experiment: SingleExperiment | Experiment,
		lastPipelineVer?: { id: number; version: string },
	) {
		this.showCloneModal(
			CloneWithRecentPipelineVersionComponent,
			experiment,
			undefined,
			lastPipelineVer,
		);
	}

	private async showCloneModal(
		component: CloneModalComponent,
		experiment?: SingleExperiment | Experiment,
		experiments?: Experiment[],
		lastPipelineVer?: { id: number; version: string },
		usePipeline?: number,
	) {
		//eslint-disable-next-line
		const self = this;
		const newPipelineVer =
			lastPipelineVer ||
			(experiment &&
				(await this.pipelineConnector.getLastVersionForPipeline(
					experiment.pipelineId,
				)));
		if (!newPipelineVer) return;

		const isButtonDisabled = (type: CloneConfirmType) =>
			function (
				this: ModalButtonOptions<CloneModal>,
				cmp?: CloneModal | undefined,
			) {
				if (!cmp) return true;
				if (cmp.newName() === '') return true;
				if (cmp.newName() === experiment?.name) return true;
				if (cmp.loading() !== null && cmp.loading() !== type)
					return true;
				return false;
			};

		const isButtonLoading = (type: CloneConfirmType) =>
			function (
				this: ModalButtonOptions<CloneModal>,
				cmp?: CloneModal | undefined,
			) {
				if (!cmp) return false;
				return cmp.loading() === type;
			};

		const confirmClone = (type: CloneConfirmType) =>
			async function (
				this: ModalButtonOptions<CloneModal>,
				cmp?: CloneModal | undefined,
			) {
				if (!cmp) return;
				const experimentId =
					experiment?.id || cmp.experimentSelected?.()?.id;
				const scenarioId =
					experiment?.scenarioId ||
					cmp.experimentSelected?.()?.scenarioId;
				if (!scenarioId || !experimentId || !newPipelineVer) return;
				cmp.loading.set(type);
				const newExperiment = !usePipeline
					? await self.experimentsConnector.runWithNewVersion(
							experimentId,
							type === 'start',
							cmp.newName(),
						)
					: await self.experimentsConnector.addNewExperiment(
							cmp.newName(),
							scenarioId,
							usePipeline,
							newPipelineVer.id,
							type === 'start',
						);
				self.modal.closeAll();
				self.router.navigate([`/experiments/${newExperiment.id}`]);
			};

		const modal = this.modal.create<
			CloneModal,
			{
				newPipelineVer: string;
				experiment: SingleExperiment | Experiment | undefined;
				experiments?: Experiment[];
			},
			{ createNew?: boolean }
		>({
			nzTitle: 'Clone experiment',
			nzContent: component,
			// nzViewContainerRef: this.viewContainerRef,
			nzData: {
				newPipelineVer: newPipelineVer.version,
				experiment,
				experiments,
			},
			nzFooter: [
				{
					label: 'Create',
					type: 'default',
					loading: isButtonLoading('no-start'),
					disabled: isButtonDisabled('no-start'),
					onClick: confirmClone('no-start'),
				},
				{
					label: 'Create & run',
					loading: isButtonLoading('start'),
					disabled: isButtonDisabled('start'),
					type: 'primary',
					onClick: confirmClone('start'),
				},
			],
		});
		// const instance = modal.getContentComponent();
		modal.afterOpen.subscribe(() => console.log('[afterOpen] emitted!'));
		// Return a result when closed
		modal.afterClose.subscribe((result) => {
			this.resolve?.(result);
		});
	}
}
