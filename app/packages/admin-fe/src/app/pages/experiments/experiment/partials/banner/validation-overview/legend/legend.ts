import { Component, computed, input } from '@angular/core';
import { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import { NzTypographyModule } from 'ng-zorro-antd/typography';

@Component({
	selector: 'app-legend',
	imports: [NzTypographyModule],
	templateUrl: './legend.html',
	styleUrl: './legend.scss',
})
export class LegendComponent {
	run = input<SingleExperimentRun | null>();

	legendEntries = computed(() => {
		const run = this.run();
		if (!run) return [];
		return [
			{
				label: 'Success',
				color: 'success',
				count: run.succeededExamples,
			},
			{ label: 'Failed', color: 'error', count: run.failedExamples },
		];
	});
}
