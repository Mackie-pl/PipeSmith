import { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import { Component, input, signal } from '@angular/core';
import { ChartComponent } from './chart/chart';
import { LegendComponent } from './legend/legend';
import { NzSegmentedModule } from 'ng-zorro-antd/segmented';
import { FormsModule } from '@angular/forms';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { Errors } from './errors/errors';
@Component({
	selector: 'app-validation-overview',
	imports: [
		ChartComponent,
		LegendComponent,
		NzSegmentedModule,
		FormsModule,
		NzFlexModule,
		Errors,
	],
	templateUrl: './validation-overview.html',
	styleUrl: './validation-overview.scss',
	host: {
		'animate.enter': 'enter-grow-height',
		'animate.leave': 'leave-shrink-height',
	},
})
export class ValidationOverview {
	run = input<SingleExperimentRun | null>();

	view = signal<'chart' | 'errors'>('chart');
	segmentedOptions = [
		{ value: 'chart', icon: 'pie-chart' },
		{ value: 'errors', icon: 'exclamation-circle' },
	];
}
