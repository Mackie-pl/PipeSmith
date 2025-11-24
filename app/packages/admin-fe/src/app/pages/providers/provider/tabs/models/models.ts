import { Provider } from '@admin/pages/providers/providers.service';
import {
	Component,
	input,
	output,
	computed,
	resource,
	inject,
	signal,
} from '@angular/core';
import { NzFlexModule } from 'ng-zorro-antd/flex';
import { NzListModule } from 'ng-zorro-antd/list';
import { ProvidersService } from '@admin/pages/providers/providers.service';
import { FormsModule } from '@angular/forms';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import type { ModelVariantRawApiResponse } from '@be/modules/inference/providers/model';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';

@Component({
	selector: 'app-models',
	imports: [
		NzFlexModule,
		NzListModule,
		FormsModule,
		NzTagModule,
		NzButtonModule,
		NzInputModule,
		NzPopconfirmModule,
	],
	templateUrl: './models.html',
	styleUrl: './models.scss',
})
export class Models {
	provider = input<Provider | null>(null);
	reload = output<void>();

	private readonly service = inject(ProvidersService);

	filterValue = signal('');
	operationsLoading = signal(false);
	loading = computed(
		() => this.operationsLoading() || this.availableModels.isLoading(),
	);

	availableModelsRequested = signal<number | undefined>(undefined);
	availableModels = resource({
		params: () => {
			if (!this.availableModelsRequested()) return undefined;
			const id = this.provider()?.id.toString();
			return id ? { id } : undefined;
		},
		loader: ({ params }) => this.service.getAvailableModels(params.id),
	});

	filteredModelsList = computed(() => {
		const provider = this.provider();
		if (!provider) return [];

		const pinnedModels = provider.models;
		const availableModels = this.availableModels.hasValue()
			? this.availableModels
					.value()
					?.filter(
						(model) =>
							!pinnedModels.some(
								(pinned) => pinned.model.name === model.id,
							),
					)
					.map((model, i) => ({
						id: i,
						model: {
							id: i,
							name: model.id,
							pricingId: null,
							rawData: model,
						},
					})) || []
			: [];
		const allModels = [...pinnedModels, ...availableModels];
		console.log('allModels', allModels);
		return allModels.filter((model) => {
			const modelName = model.model?.name.toLowerCase();
			const searchWords = this.filterValue().toLowerCase().split(' ');
			return searchWords.every((word) => modelName.includes(word));
		});
	});

	async pinModel(model: ModelVariantRawApiResponse) {
		const provider = this.provider();
		if (!provider) return;
		this.operationsLoading.set(true);

		const newModelProvided = await this.service.pinModel(provider, model);
		if (newModelProvided) this.reload.emit();
		// this.provider.set({
		// 	...provider,
		// 	models: provider.models.concat(newModelProvided),
		// });
		// this.cdr.detectChanges();
		this.operationsLoading.set(false);
	}

	async unpinModel(id: number) {
		const provider = this.provider();
		console.log('unpinModel provider', provider);
		if (!provider) return;
		this.operationsLoading.set(true);

		try {
			await this.service.unpinModel(provider.id.toString(), id);
			this.reload.emit();
			// Only update local state after successful backend deletion
			// this.provider.set({
			// 	...provider,
			// 	models: provider.models.filter((model) => model.id !== id),
			// });
			// console.log('provider.models', provider.models);

			// this.cdr.detectChanges();
		} catch (error) {
			console.error('Failed to unpin model:', error);
			// Optionally show user-friendly error message
		}
		this.operationsLoading.set(false);
	}

	requestAvailableModels() {
		this.availableModelsRequested.set(Date.now());
	}
}
