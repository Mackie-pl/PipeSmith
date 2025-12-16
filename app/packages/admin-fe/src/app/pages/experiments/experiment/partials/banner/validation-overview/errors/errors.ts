import { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import {
	Component,
	computed,
	effect,
	ElementRef,
	input,
	signal,
	viewChild,
} from '@angular/core';
import type Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js/auto';

const chartConfig: ChartConfiguration<'bar'> = {
	type: 'bar',
	options: {
		indexAxis: 'y',
		scales: {
			x: {
				beginAtZero: true,
				max: 10,
			},
		},
	},
	data: {
		labels: [''],
		datasets: [
			{
				data: [0],
				borderWidth: 0,
				backgroundColor: 'red',
			},
		],
	},
};

@Component({
	selector: 'app-errors',
	imports: [],
	template: ` @if (noErrors()) {
			no errors
		} @else {
			<canvas #canvas></canvas>
		}`,
	styleUrl: './errors.scss',
})
export class Errors {
	run = input<SingleExperimentRun | null>();
	canvas = viewChild('canvas', {
		read: ElementRef,
	});
	chart: Chart | null = null;
	noErrors = signal(false);

	validationResults = computed(() => {
		const run = this.run();
		if (!run) return [0, 0];
		return [run.succeededExamples, run.failedExamples];
	});

	constructor() {
		effect(async () => {
			const run = this.run();
			console.log('run', run);
			if (!run?.validationErrorCounts) return this.noErrors.set(true);
			const canvasEl = this.canvas()?.nativeElement;
			if (!canvasEl) return;
			const {
				Chart,
				BarController,
				BarElement,
				CategoryScale,
				LinearScale,
			} = await import('chart.js');
			Chart.register(
				BarController,
				BarElement,
				CategoryScale,
				LinearScale,
			);
			chartConfig.data.datasets[0].data = Object.values(
				run.validationErrorCounts,
			);
			// change XXX_YYY to Xxx Yyy
			chartConfig.data.labels = Object.keys(
				run.validationErrorCounts,
			).map((key) =>
				key
					.toLowerCase()
					.replace(/_/g, ' ')
					.replace(/\b\w/g, (c) => c.toUpperCase()),
			);
			chartConfig.options!.scales!.x!.max =
				run.succeededExamples + run.failedExamples;
			console.log('chartConfig', chartConfig);
			this.chart = new Chart(canvasEl, chartConfig as ChartConfiguration);
		});
	}
}
