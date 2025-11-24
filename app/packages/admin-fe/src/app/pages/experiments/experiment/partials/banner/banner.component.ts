import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
} from '@angular/core';
import type { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import { DatePipe } from '@angular/common';
import { DateAgoPipe } from '@admin/shared/pipes/date-ago.pipe';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { RunStepUpdate, RunUpdate } from '../../types';
import { DurationPipe } from '@admin/shared/pipes/duration.pipe';
import { ValidationOverview } from './validation-overview/validation-overview';
import { Progress } from './progress/progress';
import { CostPipe } from '@admin/shared/pipes/cost.pipe';

@Component({
	selector: 'app-banner',
	imports: [
		DatePipe,
		DateAgoPipe,
		Progress,
		NzDropDownModule,
		NzButtonModule,
		NzIconModule,
		DurationPipe,
		ValidationOverview,
		CostPipe,
	],
	templateUrl: './banner.component.html',
	styleUrl: './banner.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		'[style.background-color]': 'borderColor()',
		'[class.active]': 'isActive()',
	},
})
export class BannerComponent {
	run = input<SingleExperimentRun | null>();
	runStepUpdates = input<RunStepUpdate[]>();
	runUpdates = input<RunUpdate[]>();
	experimentStarting = input<boolean>();

	cancelRun = output<void>();
	runExperiment = output<void>();
	seeBelow = output<void>();
	openOnNewTab = output<void>();

	status = computed(() => {
		if (this.experimentStarting()) return 'INIT';
		const recentRunUpdate = this.runUpdates()?.at(0);
		console.log('recentRunUpdate', recentRunUpdate);
		if (recentRunUpdate) return recentRunUpdate.status;
		const run = this.run();
		if (!run) return 'PENDING';
		return run.status;
	});

	// backgroundColor = computed(() => {
	// 	const run = this.run();
	// 	if (!run) return '#fff';
	// 	if (run.status === 'PENDING') return '#fff';
	// 	if (run.status === 'RUNNING') return '#fff';
	// 	if (run.status === 'COMPLETED') return '#fff';
	// 	if (run.status === 'FAILED') return '#fff';
	// 	return '#fff';
	// });

	isActive = computed(
		() => this.experimentStarting() || this.status() === 'RUNNING',
	);

	borderColor = computed(() => {
		const status = this.status();
		console.log('status, ', status);
		if (!status) return '#fff';
		if (status === 'PENDING') return '#fff';
		if (status === 'RUNNING') return '#0fb400';
		if (status === 'COMPLETED') return '#fff';
		if (status === 'INIT') return '#0fb400';
		if (status === 'CANCELED') return 'GoldenRod';
		if (status === 'FAILED') return '#f00';
		return '#fff';
	});

	allStepsCount = input<number>();

	duration = computed(() => {
		const run = this.run();
		if (!run || !run.endedAt || !run.createdAt) return 0;
		console.log(typeof run.endedAt);
		return (
			new Date(run.endedAt).getTime() - new Date(run.createdAt).getTime()
		);
	});
}
