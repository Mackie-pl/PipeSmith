import {
	ChangeDetectionStrategy,
	Component,
	effect,
	inject,
	signal,
} from '@angular/core';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { FormsModule } from '@angular/forms';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NZ_MODAL_DATA, NzModalRef } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { WizardInterface } from '../wizard.types';
import type { ProviderPlainInputCreate } from '@prismabox/Provider';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';

@Component({
	selector: 'app-openrouter',
	imports: [
		NzStepsModule,
		FormsModule,
		NzFormModule,
		NzInputModule,
		NzSwitchModule,
		NzInputNumberModule,
	],
	templateUrl: './openrouter.html',
	styleUrl: './openrouter.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenRouterWizardComponent implements WizardInterface {
	readonly DEFAULT_NAME = 'OpenRouter';
	readonly STEPS_COUNT = 2;
	step = signal(0);
	name = signal('');
	apiKey = signal('');

	readonly nzModalData: { otherNames: string[] } = inject(NZ_MODAL_DATA);
	readonly nzModalRef = inject(NzModalRef);

	constructor() {
		this.name.set(this.DEFAULT_NAME);
		let attempt = 1;
		console.log('other names', this.nzModalData);
		while (this.nzModalData.otherNames.includes(this.name())) {
			this.name.set(this.name() + ` (${attempt++})`);
		}

		console.log(this.nzModalRef);

		effect(() => {
			const step = this.step();
			if (step === 0) {
				this.nzModalRef.updateConfig({
					nzOkDisabled: this.name().length === 0,
				});
			} else if (step === 1) {
				this.nzModalRef.updateConfig({
					nzOkDisabled: this.apiKey().length === 0,
				});
			}
		});
	}

	getResult(): typeof ProviderPlainInputCreate.static {
		return {
			name: this.name(),
			allowModelSearch: true,
			isLocal: false,
			isOpenAICompatible: true,
			pingPath: '/ping',
			baseUrl: 'https://openrouter.ai/api/v1',
			pingInterval: null,
			autoPinOnEntry: false,
			autoPin: false,

			autoPinInterval: null,
			apiKey: this.apiKey(),
		};
	}
}
