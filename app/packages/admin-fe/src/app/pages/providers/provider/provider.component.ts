import {
	Component,
	ChangeDetectionStrategy,
	computed,
	signal,
	input,
	resource,
	inject,
} from '@angular/core';
import { Provider, ProvidersService } from '../providers.service';
import { General } from './tabs/general/general';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { Header } from './header/header';
import { Models } from './tabs/models/models';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Keys } from './tabs/keys/keys';

@Component({
	selector: 'app-provider',
	templateUrl: './provider.component.html',
	styleUrls: ['./provider.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NzTabsModule, NzBadgeModule, Header, General, Models, Keys],
})
export class ProviderComponent {
	readonly providerId = input.required<string>({ alias: 'id' });
	autoPing = false;
	manualPingResult = signal<{
		isRunning: boolean;
		lastChecked: number;
	} | null>(null);
	isRunning = computed(() => {
		if (!this.provider.hasValue()) return undefined;
		const provider = this.provider.value();
		if (!provider) return false;
		const manualCheck = this.manualPingResult();
		const autoCheck = this.service
			.providersState()
			.find((p) => p.id === provider.id);
		if (
			manualCheck &&
			manualCheck.lastChecked > (autoCheck?.lastRunningCheck || 0)
		) {
			return manualCheck.isRunning;
		}
		return autoCheck?.isRunning;
	});
	provider = resource({
		params: () => ({ id: this.providerId() }),
		loader: ({ params }) => this.service.getProvider(params.id),
	});
	// autoCheckModels = false
	// filteredModelsList: (ModelProvided & { model: Model | null })[] = [];

	private readonly service = inject(ProvidersService);
	private message = inject(NzMessageService);

	async updateProvider(updateData: Omit<Provider, 'models' | 'keys'>) {
		const success = await this.service.updateProvider(
			this.providerId(),
			updateData,
		);
		if (success) {
			this.provider.reload();
			this.message.success('Provider updated successfully');
		}
	}

	async checkIfProviderIsRunning() {
		const providerId = this.providerId();
		if (!providerId) return;
		const result = await this.service.checkIfProviderIsRunning(
			providerId.toString(),
		);
		this.manualPingResult.set({
			isRunning: result,
			lastChecked: Date.now(),
		});
	}

	// async getAvailableModels() {
	// 	const provider = this.provider();
	// 	if (!provider) return;
	// 	this.availableModels.set(
	// 		(await this.service.getAvailableModels(provider.id.toString())) ||
	// 			[],
	// 	);
	// 	this.cdr.detectChanges();
	// 	console.log('availableModels', this.availableModels);
	// }
}
