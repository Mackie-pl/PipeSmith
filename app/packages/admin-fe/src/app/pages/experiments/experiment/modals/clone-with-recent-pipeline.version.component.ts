import {
	Component,
	effect,
	inject,
	input,
	Signal,
	signal,
	WritableSignal,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalRef, NZ_MODAL_DATA } from 'ng-zorro-antd/modal';
import { SingleExperiment } from '../../experiments.connector';
import { NzInputModule } from 'ng-zorro-antd/input';
import { FormsModule } from '@angular/forms';
import { CloneConfirmType } from '../types';
import { Experiment } from '@admin/pages/pipelines/pipelines.service';

@Component({
	selector: 'nz-modal-custom-component',
	imports: [NzButtonModule, NzInputModule, FormsModule],
	template: `
		<div>
			<p>
				You can create the same experiment but with latest pipeline
				version ({{ nzModalData.newPipelineVer }}).
			</p>
			<p>Please select name:</p>
			<input
				nz-input
				placeholder="Enter name for cloned experiment"
				[(ngModel)]="newName"
				type="text"
			/>
			<button nz-button nzType="link" (click)="changeNameToUseDate()">
				Use date
			</button>
			<button nz-button nzType="link" (click)="changeNameToUseVersion()">
				Use version
			</button>
		</div>
	`,
})
export class CloneWithRecentPipelineVersionComponent {
	// newPipelineVer = input<string>();
	// experiment = input<SingleExperiment>();
	readonly #modal = inject(NzModalRef);
	readonly nzModalData: {
		newPipelineVer: string;
		experiment: SingleExperiment | Experiment;
	} = inject(NZ_MODAL_DATA);
	newName = signal('');
	loading: WritableSignal<null | CloneConfirmType> = signal(null);

	destroyModal(): void {
		this.#modal.destroy({ data: 'this the result data' });
	}

	changeNameToUseDate() {
		this.newName.set(
			`${this.nzModalData.experiment?.name} (${new Date().toLocaleString()})`,
		);
	}

	changeNameToUseVersion() {
		this.newName.set(
			`${this.nzModalData.experiment?.name} (${this.nzModalData.newPipelineVer})`,
		);
	}

	constructor() {
		this.changeNameToUseVersion();

		// effect(() => {
		// 	const usingOldName =
		// 		this.newName() === this.nzModalData.experiment?.name;
		// 	const footerItems = this.#modal.getConfig().nzFooter;
		// 	if (!footerItems || !Array.isArray(footerItems)) return;
		// 	// this.#modal.updateConfig({
		// 	// 	...this.#modal.getConfig(),
		// 	// 	nzFooter: footerItems.map((button) => ({
		// 	// 		...button,
		// 	// 		disabled: usingOldName,
		// 	// 	})),
		// 	// });
		// });
	}
}
