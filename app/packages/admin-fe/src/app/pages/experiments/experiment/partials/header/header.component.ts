import {
	ExperimentsConnector,
	SingleExperiment,
} from '@admin/pages/experiments/experiments.connector';
import { PipelineVersion } from '@admin/pages/pipelines/pipelines.service';
import { Price } from '@admin/shared/components/price/price';
import { StatusTagComponent } from '@admin/shared/components/status-tag/status-tag.component';
import {
	Component,
	computed,
	inject,
	input,
	output,
	resource,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzPageHeaderModule } from 'ng-zorro-antd/page-header';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzTagModule } from 'ng-zorro-antd/tag';
@Component({
	selector: 'app-header',
	imports: [
		NzPageHeaderModule,
		NzBreadCrumbModule,
		RouterLink,
		StatusTagComponent,
		NzTagModule,
		NzIconModule,
		NzSpaceModule,
		NzDropDownModule,
		NzButtonModule,
		NzToolTipModule,
		Price,
	],
	templateUrl: './header.component.html',
	styleUrl: './header.component.scss',
})
export class HeaderComponent {
	experiment = input<SingleExperiment | undefined | null>();
	pipelineVersion = input<PipelineVersion | undefined | null>();
	experimentStarting = input<boolean>();

	runExperiment = output<void>();
	cloneWithRecentPipelineVersion = output<void>();
	deleteAllRuns = output<void>();
	deleteExperiment = output<void>();

	connector = inject(ExperimentsConnector);

	priceResource = resource({
		params: () => {
			const scenarioId = this.experiment()?.scenarioId;
			const pipelineVersionId = this.pipelineVersion()?.id;
			const experimentId = this.experiment()?.id;
			if (!scenarioId || !pipelineVersionId) return undefined;
			return {
				scenarioId,
				pipelineVersionId,
				experimentId,
			};
		},
		loader: async ({ params }) => {
			const res = await this.connector.getPrice(params, true);
			return res;
		},
	});

	newerPipelineVersionAvailable = computed(() => {
		const experiment = this.experiment();
		if (!experiment) return false;
		const pipelineVer = experiment.pipelineVersion;
		if (!pipelineVer) return false;
		const newerVer = this.pipelineVersion();
		if (!newerVer) return false;
		const newerVerCreatedAt = new Date(newerVer.createdAt);
		const pipelineVerCreatedAt = new Date(pipelineVer.createdAt);
		const isNewerVerAvailable = newerVerCreatedAt > pipelineVerCreatedAt;
		if (!isNewerVerAvailable) return false;

		// if user already created experiment with same data & newer version, don't show notification
		const experimentWithNewerVersionExists =
			this.experiment()?.pipeline.experiments.find((e) => {
				return (
					new Date(e.pipelineVersion.createdAt) > pipelineVerCreatedAt
				);
			});
		if (experimentWithNewerVersionExists) return false;
		return true;
	});

	showRunButton = computed(() => {
		const experiment = this.experiment();
		if (!experiment?.runs.length) return false;
		if (experiment.runs[0].status === 'RUNNING') return false;
		return true;
	});
}
