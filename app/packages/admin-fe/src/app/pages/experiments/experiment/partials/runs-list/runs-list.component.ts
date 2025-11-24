import {
	ChangeDetectionStrategy,
	Component,
	effect,
	input,
	model,
	signal,
} from '@angular/core';
import { NzListModule } from 'ng-zorro-antd/list';
import { DatePipe } from '@angular/common';
import { DateAgoPipe } from '@admin/shared/pipes/date-ago.pipe';
import { SingleExperimentRun } from '@admin/pages/experiments/experiments.connector';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
	selector: 'app-runs-list',
	imports: [
		NzListModule,
		DatePipe,
		DateAgoPipe,
		NzIconModule,
		NzTooltipModule,
		NzButtonModule,
	],
	templateUrl: './runs-list.component.html',
	styleUrl: './runs-list.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunsListComponent {
	firstListRenderComplete = signal(false);
	runs = input<SingleExperimentRun[]>();
	selected = model<SingleExperimentRun | null>();

	constructor() {
		effect(() => {
			const runs = this.runs();
			if (!runs?.length) return;
			setTimeout(() => this.firstListRenderComplete.set(true));
		});
	}
}
