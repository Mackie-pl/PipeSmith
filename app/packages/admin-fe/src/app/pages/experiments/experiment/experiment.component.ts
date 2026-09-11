import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	linkedSignal,
	resource,
	Signal,
	signal,
	viewChild,
} from '@angular/core';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import {
	ExperimentsConnector,
	SingleExperimentRun,
} from '../experiments.connector';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzGridModule } from 'ng-zorro-antd/grid';
import { NzTypographyModule } from 'ng-zorro-antd/typography';
import { BannerComponent } from './partials/banner/banner.component';
import { NzSplitterModule } from 'ng-zorro-antd/splitter';
import { RunsListComponent } from './partials/runs-list/runs-list.component';
import { RunDetailsComponent } from './partials/run-details/run-details.component';
import { RunStepUpdate, RunUpdate } from './types';
import { PipelinesService } from '@admin/pages/pipelines/pipelines.service';
import { HeaderComponent } from './partials/header/header.component';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { CloneExperimentService } from '@admin/shared/services/clone-experiment.service';

@Component({
	selector: 'app-experiment',
	imports: [
		NzFlexModule,
		NzButtonModule,
		NzPageHeaderModule,
		NzBreadCrumbModule,
		NzTagModule,
		NzSpaceModule,
		NzDropDownModule,
		NzIconModule,
		NzGridModule,
		NzTypographyModule,
		BannerComponent,
		NzSplitterModule,
		RunsListComponent,
		RunDetailsComponent,
		HeaderComponent,
		NzModalModule,
	],
	templateUrl: './experiment.component.html',
	styleUrl: './experiment.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExperimentComponent {
	private readonly connector = inject(ExperimentsConnector);
	private readonly pipelineConnector = inject(PipelinesService);

	private _route = inject(ActivatedRoute);
	private cloneExperimentService = inject(CloneExperimentService);
	private router = inject(Router);

	readonly experimentId = toSignal<number>(
		this._route.params.pipe(map((res: Params) => +res['id'])),
	);
	experimentStarting = signal(false);

	runDetails = viewChild(RunDetailsComponent, {
		read: ElementRef,
	});

	experiment = resource({
		loader: async () => {
			const id = this.experimentId();
			if (!id) return null;
			const res = await this.connector.getExperiment(id);
			this.experimentStarting.set(false);
			return res;
		},
	});

	pipelineVersionResource = resource({
		params: () => this.experiment.value()?.pipelineId,
		loader: async ({ params }) => {
			console.log('pipelineResource', params);
			if (!params) return null;
			const res =
				await this.pipelineConnector.getLastVersionForPipeline(params);
			return res;
		},
	});

	private requestedRunId = toSignal(
		this._route.queryParamMap.pipe(map(params => Number(params.get('runId')) || null)),
	);
	selectedRun = linkedSignal({
		source: () => ({
			runs: this.experiment.value()?.runs ?? [],
			requestedId: this.requestedRunId(),
		}),
		computation: (source, previous): SingleExperimentRun | null => {
			const id = source.requestedId !== previous?.source.requestedId
				? source.requestedId : previous?.value?.id ?? source.requestedId;
			return source.runs.find(run => run.id === id) ?? null;
		},
	});

	lastRun = computed(() => {
		const experiment = this.experiment.value();
		if (!experiment) return null;
		return experiment.runs[0];
	});

	allStepsCount = computed(() => {
		const run = this.lastRun();
		if (!run) return 0;
		return run.totalSteps;
	});

	runUpdates: Signal<RunUpdate[]> = computed(() => {
		const allEvents = this.connector.wsEvBus();
		return allEvents
			.filter((ev) => ev.runId === this.lastRun()?.id)
			.filter((ev) => {
				const prefix = ev.type.split(':')[0];
				return prefix === 'run';
			})
			.reverse()
			.map((ev) => {
				function isCorrectType(
					type: string,
				): type is RunUpdate['status'] {
					return ['RUNNING', 'COMPLETED', 'FAILED'].includes(type);
				}
				const type = ev.type.split(':')[1].toUpperCase();
				return {
					runId: ev.runId,
					status: isCorrectType(type) ? type : 'PENDING',
				};
			});
	});

	// get updates of run steps
	runStepUpdates: Signal<RunStepUpdate[]> = computed(() => {
		const allEvents = this.connector.wsEvBus();
		return allEvents
			.filter((ev) => ev.runId === this.lastRun()?.id)
			.filter((ev) => {
				const prefix = ev.type.split(':')[0];
				return prefix === 'step';
			})
			.reverse()
			.map((ev) => {
				function isCorrectType(
					type: string,
				): type is RunStepUpdate['status'] {
					return ['RUNNING', 'COMPLETED', 'FAILED'].includes(type);
				}
				const type = ev.type.split(':')[1].toUpperCase();
				return {
					runStepId: ev.runStepId,
					status: isCorrectType(type) ? type : 'PENDING',
					runId: ev.runId,
					handlerType: ev.handlerType,
				};
			});
	});

	constructor() {
		const time = Date.now();
		const consumedEvIds: string[] = [];
		effect(() => {
			const events = this.connector.wsEvBus();
			console.log(events);
			for (const ev of events) {
				if (ev.time < time) continue;
				if (consumedEvIds.includes(ev.id)) continue;
				consumedEvIds.push(ev.id);

				switch (ev.type) {
					case 'run:canceled':
						this.experiment.reload();
						break;
					case 'run:completed':
						this.experiment.reload();
						break;
					// case 'step:running':
					// 	this.experiment.reload();
					// 	break;
					// case 'step:completed':
					// 	this.experiment.reload();
					// 	break;
					case 'run:failed':
						this.experiment.reload();
						break;
				}
			}
		});
	}

	async runExperiment() {
		const experimentId = this.experimentId();
		if (!experimentId) return;
		this.experimentStarting.set(true);
		await this.connector.runExperiment(experimentId).catch(() => []);
		this.experiment.reload();
	}

	cancelRun() {
		const runId = this.lastRun()?.id;
		if (!runId) return;
		this.connector.cancelRun(runId);
	}

	async deleteSelectedRun() {
		const runId = this.selectedRun()?.id;
		if (!runId) return;
		await this.connector.deleteRun(runId);
		this.selectedRun.set(null);
		this.experiment.reload();
	}

	openOnNewTab(run: SingleExperimentRun) {
		const url = `/experiments/${this.experimentId()}/runs/${run.id}`;
		window.open(url, '_blank');
	}

	cloneWithRecentPipelineVersion() {
		const experiment = this.experiment.value();
		if (!experiment) return;
		this.cloneExperimentService.cloneWithRecentPipelineVersion(
			experiment,
			this.pipelineVersionResource.value() || undefined,
		);
	}

	async deleteAllRuns() {
		const experimentId = this.experimentId();
		if (!experimentId) return;
		await this.connector.deleteAllRuns(experimentId);
		this.experiment.reload();
	}

	async deleteExperiment() {
		const experimentId = this.experimentId();
		if (!experimentId) return;
		await this.connector.deleteExperiment(experimentId);
		this.router.navigate(['/experiments']);
	}

	seeBelow() {
		this.selectedRun.set(this.lastRun());
		const element = this.runDetails()?.nativeElement;
		if (element) {
			element.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
	}
}
