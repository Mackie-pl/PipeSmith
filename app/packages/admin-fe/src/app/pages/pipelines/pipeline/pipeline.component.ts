import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
	resource,
} from '@angular/core';
import { PipelinesService } from '../pipelines.service';
import { HeaderComponent } from './partials/header/header.component';
import { ExperimentsListComponent } from './partials/experiments-list/experiments-list.component';
import { EmptyComponent } from '@admin/shared/components/placeholders/empty/empty.component';
import { NzSpinModule } from 'ng-zorro-antd/spin';
@Component({
	selector: 'app-pipeline',
	imports: [
		HeaderComponent,
		ExperimentsListComponent,
		EmptyComponent,
		NzSpinModule,
	],
	templateUrl: './pipeline.component.html',
	styleUrl: './pipeline.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PipelineComponent {
	private readonly service = inject(PipelinesService);
	readonly pipelineId = input<number>(undefined, {
		alias: 'id',
	});

	loading = computed(
		() =>
			this.pipelineResource.isLoading() ||
			this.experimentsResource.isLoading(),
	);
	error = computed(
		() => this.pipelineResource.error() || this.experimentsResource.error(),
	);
	notFound = computed(() => this.pipelineResource.value() === null);

	pipelineResource = resource({
		params: this.pipelineId,
		loader: async ({ params }) => {
			const res = await this.service.getPipeline(params);
			return res?.item;
		},
	});

	experimentsResource = resource({
		params: this.pipelineId,
		loader: async ({ params }) => {
			const res = await this.service.getExperiments(params);
			return res;
		},
	});
}
