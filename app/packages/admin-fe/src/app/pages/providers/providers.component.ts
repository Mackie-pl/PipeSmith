import {
	Component,
	ChangeDetectionStrategy,
	signal,
	ChangeDetectorRef,
	inject,
	resource,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { FormsModule } from '@angular/forms';
import { NzListModule } from 'ng-zorro-antd/list';
import { RouterLink } from '@angular/router';
import { NzSpaceModule } from 'ng-zorro-antd/space';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { ProvidersService } from './providers.service';
import { NzCardModule } from 'ng-zorro-antd/card';
import { VllmWizardComponent } from './wizards/vllm/vllm.component';
import { firstValueFrom } from 'rxjs';
import type { ProviderInputCreate } from '@prismabox/Provider';
import { WizardInterface } from './wizards/wizard.types';
import { computed } from '@angular/core';
import { OpenRouterWizardComponent } from './wizards/openrouter/openrouter';
import { GoogleAiStudioWizardComponent } from './wizards/google-ai-studio/google-ai-studio';

const WizardType = {
	VLLM: 'vllm',
	OPEN_ROUTER: 'openrouter',
	GOOGLE_AI_STUDIO: 'google-ai-studio',
} as const;
type WizardType = (typeof WizardType)[keyof typeof WizardType];

const WIZARD_LABELS: Record<WizardType, string> = {
	vllm: 'vLLM',
	openrouter: 'OpenRouter',
	'google-ai-studio': 'Google AI Studio',
};

@Component({
	selector: 'app-providers',
	templateUrl: './providers.component.html',
	styleUrl: './providers.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		NzButtonModule,
		NzModalModule,
		NzInputModule,
		FormsModule,
		NzListModule,
		RouterLink,
		NzSpaceModule,
		NzFlexModule,
		NzTagModule,
		NzPopconfirmModule,
		NzModalModule,
		NzCardModule,
	],
})
export class ProvidersComponent {
	// providers
	// providers = signal<ProviderWithModels[]>([]);
	isModalVisible = signal(false);
	newProviderName = '';
	WizardType = WizardType;

	private readonly modal = inject(NzModalService);

	providersResource = resource({
		loader: () => this.service.getProviders(),
		defaultValue: [],
	});

	providersWithState = computed(() => {
		const providers = this.providersResource.value();
		const state = this.service.providersState();

		console.log('state', state);
		return providers.map((p) => ({
			...p,
			state: state?.find((s) => s.id === p.id) || {
				isRunning: undefined,
				modelsCount: undefined,
			},
		}));
	});

	private readonly service = inject(ProvidersService);
	private readonly cdr = inject(ChangeDetectorRef);

	async ngOnInit() {
		this.providersResource.reload();
	}

	addNewProvider() {
		this.isModalVisible.set(true);
	}

	async deleteItem(id: number) {
		await this.service.deleteProvider(id.toString());
		this.providersResource.reload();
		// this.providers.set(this.providers().filter((item) => item.id !== id));
		// this.cdr.detectChanges();
	}

	async handleOk() {
		this.isModalVisible.set(false);
		this.cdr.detectChanges();
		const newItemResponse = await this.service.addNewProvider(
			this.newProviderName,
		);

		this.isModalVisible.set(false);
		this.cdr.detectChanges();
		const newItem = newItemResponse?.item;
		if (!newItem) {
			throw new Error('Failed to add new provider');
		}
		this.providersResource.reload();
		console.log('Provider added');
	}

	async handleWizardOk(result: typeof ProviderInputCreate.static) {
		const newItemResponse =
			await this.service.addNewProviderWithData(result);
		this.cdr.detectChanges();
		const newItem = newItemResponse?.item;
		if (!newItem) {
			throw new Error('Failed to add new provider');
		}
		this.providersResource.reload();
		console.log('Provider added');
	}

	handleCancel() {
		this.isModalVisible.set(false);
	}

	async addNewProviderWithWizard(type: WizardType) {
		const type2Component = {
			vllm: VllmWizardComponent,
			openrouter: OpenRouterWizardComponent,
			'google-ai-studio': GoogleAiStudioWizardComponent,
		} as const;
		const otherNames = this.providersResource
			.value()
			.map((item) => item.name);
		const modal = this.modal.create<
			WizardInterface,
			{ otherNames: string[] },
			typeof ProviderInputCreate.static
		>({
			nzTitle: `Add ${WIZARD_LABELS[type]} as new provider`,
			nzContent: type2Component[type],
			// nzViewContainerRef: this.viewContainerRef,
			nzData: {
				otherNames,
			},
			nzOkText: 'Next',
			nzOnOk: async (m) => {
				if (m.step() + 1 === m.STEPS_COUNT) {
					const result = m.getResult.bind(m)();
					modal.updateConfig({
						nzOkLoading: true,
					});
					await this.handleWizardOk(result);
					modal.updateConfig({
						nzOkLoading: false,
					});
				} else {
					if (m.nextStep) {
						m.nextStep();
					} else {
						m.step.update((s) => s + 1);
					}
					return false;
				}
				return true;
			},
			// nzFooter: [
			//   {
			// 	label: 'change component title from outside',
			// 	onClick: componentInstance => {
			// 	  componentInstance!.title = 'title in inner component is changed';
			// 	}
			//   }
			// ]
		});
		const result = await firstValueFrom(modal.afterClose);
		console.log(result);
	}
}
