import { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import { Component, computed, input } from '@angular/core';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { RunStatus, RunStepUpdate } from '../../../types';
import { HandlerType } from '@admin/pages/pipelines/pipeline/builder/rete/types';

@Component({
	selector: 'app-progress',
	imports: [NzTooltipModule],
	templateUrl: './progress.html',
	styleUrl: './progress.scss',
})
export class Progress {
	run = input<SingleExperimentRun | null>(null);
	runStepUpdates = input.required<RunStepUpdate[] | null>();
	RunStatus = RunStatus;
	relevantRunStepUpdates = computed(() => {
		const runStepUpdates = this.runStepUpdates();
		if (!runStepUpdates) return [];
		const runId = this.run()?.id;
		if (!runId) return [];
		const excludedHandlerTypes: HandlerType[] = [
			HandlerType.ENTRY,
			HandlerType.EXIT,
		];
		return runStepUpdates.filter(
			(update) =>
				update.runId === runId &&
				!excludedHandlerTypes.includes(update.handlerType),
		);
	});

	completedPercent = computed(() => {
		if (!this.run()) return 0;
		const updates = this.relevantRunStepUpdates() || [];
		const completed =
			this.run()!.completedSteps +
			updates.filter((update) => update.status === RunStatus.COMPLETED)
				.length;
		return Math.round((completed / this.run()!.totalSteps) * 100);
	});

	failedPercent = computed(() => {
		if (!this.run()) return 0;
		const updates = this.relevantRunStepUpdates() || [];
		const failed =
			this.run()!.failedSteps +
			updates.filter((update) => update.status === RunStatus.FAILED)
				.length;
		return Math.round((failed / this.run()!.totalSteps) * 100);
	});

	runningPercent = computed(() => {
		const run = this.run();
		if (!run) return 0;
		const updates = this.relevantRunStepUpdates() || [];
		const startedNotFinished =
			run.startedSteps -
			(run.completedSteps + run.failedSteps + run.cancelledSteps);
		const startedFromUpdates = updates.filter(
			(update) => update.status === RunStatus.RUNNING,
		).length;
		const finishedArr: RunStatus[] = [
			RunStatus.CANCELED,
			RunStatus.FAILED,
			RunStatus.COMPLETED,
		];
		const finishedFromUpdates = updates.filter((update) =>
			finishedArr.includes(update.status),
		).length;
		const running =
			startedNotFinished + startedFromUpdates - finishedFromUpdates;
		return Math.round((running / this.run()!.totalSteps) * 100);
	});

	canceledPercent = computed(() => {
		if (!this.run()) return 0;
		const updates = this.relevantRunStepUpdates() || [];
		const canceled =
			this.run()!.cancelledSteps +
			updates.filter((update) => update.status === RunStatus.CANCELED)
				.length;
		return Math.round((canceled / this.run()!.totalSteps) * 100);
	});

	tooltip = computed(() => {
		const run = this.run();
		if (!run) return '';
		const all = run.totalSteps;
		const started = run.startedSteps;
		const completed = run.completedSteps;
		const canceled = run.cancelledSteps;
		const failed = run.failedSteps;
		return `Steps status: ${all} total / ${started} started / ${completed} done / ${failed} failed / ${canceled} canceled`;
	});
}
