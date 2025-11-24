import { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import {
	Component,
	viewChild,
	effect,
	ElementRef,
	input,
	computed,
} from '@angular/core';
import type Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js/auto';

const chartConfig = {
	type: 'doughnut',
	data: {
		labels: ['Success', 'Failed'],
		datasets: [
			{
				data: [0, 0],
				backgroundColor: [
					'rgba(75, 192, 192, 1)',
					'rgba(255, 99, 132, 1)',
				],
				borderWidth: 0,
			},
		],
	},
};

@Component({
	selector: 'app-chart',
	imports: [],
	template: `<canvas #canvas></canvas>`,
	styleUrl: './chart.scss',
})
export class ChartComponent {
	run = input<SingleExperimentRun | null>();
	canvas = viewChild('canvas', {
		read: ElementRef,
	});
	chart: Chart | null = null;

	validationResults = computed(() => {
		const run = this.run();
		if (!run) return [0, 0];
		return [run.succeededExamples, run.failedExamples];
	});

	constructor() {
		effect(async () => {
			const canvasEl = this.canvas()?.nativeElement;
			if (!canvasEl) return;
			const { Chart, DoughnutController, ArcElement } = await import(
				'chart.js'
			);
			// register DoughnutController and ArcElement
			Chart.register(DoughnutController, ArcElement);
			chartConfig.data.datasets[0].data = this.validationResults();
			console.log('chartConfig', chartConfig);
			this.chart = new Chart(canvasEl, chartConfig as ChartConfiguration);
		});
	}
}
