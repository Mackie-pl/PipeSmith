import {
	ChangeDetectionStrategy,
	Component,
	inject,
	input,
	output,
} from '@angular/core';
import {
	ExperimentsConnector,
	RunDetails,
	SingleExperiment,
	SingleExperimentRun,
} from '../../../experiments.connector';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzResultComponent } from 'ng-zorro-antd/result';
import { ExamplesTableComponent } from '../../run/examples-table/examples-table.component';

@Component({
	selector: 'app-run-details',
	imports: [
		// JsonPipe,
		NzButtonModule,
		NzDropDownModule,
		NzIconModule,
		NzResultComponent,
		ExamplesTableComponent,
	],
	templateUrl: './run-details.component.html',
	styleUrl: './run-details.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunDetailsComponent {
	detailsCache = new Map<number, RunDetails['item'] | null>();
	run = input<SingleExperimentRun | null>();
	experiment = input.required<SingleExperiment | null>();
	delete = output<void>();

	connector = inject(ExperimentsConnector);

	// details = resource({
	// 	params: () => this.run()?.id,
	// 	loader: async ({ params }) => {
	// 		const runId = params;
	// 		console.log('details loader', runId);
	// 		if (!runId) return null;
	// 		const cached = this.detailsCache.get(runId);
	// 		if (cached) return cached || null;
	// 		const res = await this.connector.getRunDetails(runId);
	// 		this.detailsCache.set(runId, res.item);
	// 		return res?.item || null;
	// 	},
	// });
}
