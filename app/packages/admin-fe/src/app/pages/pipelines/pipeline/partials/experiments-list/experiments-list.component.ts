import { Experiment, Pipeline } from '@admin/pages/pipelines/pipelines.service';
import {
	Component,
	input,
	ChangeDetectionStrategy,
	computed,
	inject,
} from '@angular/core';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzTypographyModule } from 'ng-zorro-antd/typography';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { SingleExperiment } from '@admin/pages/experiments/experiments.connector';
import { CloneExperimentService } from '@admin/shared/services/clone-experiment.service';
import { NzModalModule } from 'ng-zorro-antd/modal';
@Component({
	selector: 'app-experiments-list',
	imports: [
		NzCardModule,
		NzEmptyModule,
		NzIconModule,
		NzSpaceModule,
		NzFlexModule,
		NzTypographyModule,
		RouterLink,
		NzButtonModule,
		NzModalModule,
	],
	templateUrl: './experiments-list.component.html',
	styleUrl: './experiments-list.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExperimentsListComponent {
	experiments = input<Experiment[]>();
	isLoading = input<boolean>();
	pipeline = input<Pipeline>();

	cloneExperimentService = inject(CloneExperimentService);

	isLatestVersionUsed = computed(() => {
		return this.sortedExperiments()?.reduce(
			(acc, experiment) => {
				acc[experiment.id] =
					acc[experiment.id] ||
					experiment.pipelineVersion.id ===
						this.pipeline()?.versions?.[0]?.id;
				return acc;
			},
			{} as Record<number, boolean>,
		);
	});

	sortedExperiments = computed(() => {
		return [...(this.experiments() || [])].sort(
			(a, b) =>
				new Date(b.createdAt).getTime() -
				new Date(a.createdAt).getTime(),
		);
	});

	cloneWithRecentPipelineVersion(experiment: SingleExperiment | Experiment) {
		this.cloneExperimentService.cloneWithRecentPipelineVersion(experiment);
	}
}
