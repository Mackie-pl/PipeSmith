import { Experiment } from '@admin/pages/pipelines/pipelines.service';
import { DateAgoPipe } from '@admin/shared/pipes/date-ago.pipe';
import {
	Component,
	computed,
	effect,
	inject,
	signal,
	WritableSignal,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzListModule } from 'ng-zorro-antd/list';
import { NzModalRef, NZ_MODAL_DATA } from 'ng-zorro-antd/modal';
import { NzTypographyModule } from 'ng-zorro-antd/typography';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { ExperimentNameInputComponent } from '@admin/shared/components/experiment-name-input/experiment-name-input.component';
import { CloneConfirmType } from '@admin/pages/experiments/experiment/types';
import { CloneModal } from '@admin/types/component-interfaces';
@Component({
	selector: 'app-run-modal',
	imports: [
		NzButtonModule,
		NzIconModule,
		NzFlexModule,
		NzListModule,
		NzTypographyModule,
		DateAgoPipe,
		NzRadioModule,
		FormsModule,
		NzInputModule,
		ExperimentNameInputComponent,
	],
	templateUrl: './run-modal.component.html',
	styleUrl: './run-modal.component.scss',
})
export class RunModalComponent implements CloneModal {
	readonly modal = inject(NzModalRef);
	readonly nzModalData: {
		newPipelineVer: string;
		experiments: Experiment[];
	} = inject(NZ_MODAL_DATA);

	experimentSortedFromLatest = computed(() => {
		return [...this.nzModalData.experiments].sort(
			(a, b) =>
				new Date(b.createdAt).getTime() -
				new Date(a.createdAt).getTime(),
		);
	});
	experimentSelected = signal<Experiment | null>(null);
	existingName = computed(() => {
		if (!this.experimentSelected()) return '';
		return this.experimentSelected()?.name;
	});
	newName = signal('');
	experimentNameValid = signal(false);
	loading: WritableSignal<null | CloneConfirmType> = signal(null);

	constructor() {
		effect(() => {
			const latestExperiment = this.experimentSortedFromLatest()[0];
			this.experimentSelected.set(latestExperiment);
		});

		// effect(() => {
		// 	const selected = this.experimentSelected();
		// 	if (!selected) return;
		// 	this.newName.set(selected.name);
		// });
	}
}
