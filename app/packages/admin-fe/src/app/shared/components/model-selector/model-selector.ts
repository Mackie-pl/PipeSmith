import { ModelsConnector } from '@admin/shared/services/models.connector';
import { ProvidersService } from '@admin/pages/providers/providers.service';
import { ModelSelection } from '@admin/types/types';
import type { ModelVariantRawApiResponse } from '@be/modules/inference/providers/model';
import {
	Component,
	computed,
	inject,
	input,
	linkedSignal,
	model,
	output,
	resource,
	signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzMessageService } from 'ng-zorro-antd/message';

/**
 * Stable string keys, so the select does not need a `compareWith`:
 *  - `p:<variantId>`               a pinned model (a ModelVariant row exists)
 *  - `l:<providerId>:<modelName>`  a model the provider advertises but we have not pinned
 */
type OptionKey = 'null' | `p:${number}` | `l:${number}:${string}`;

interface ModelOption {
	key: OptionKey;
	label: string;
	pinned: boolean;
}

interface ProviderGroup {
	providerName: string;
	options: ModelOption[];
}

@Component({
	selector: 'app-model-selector',
	imports: [
		NzSelectModule,
		NzCheckboxModule,
		NzDividerModule,
		NzTagModule,
		FormsModule,
	],
	templateUrl: './model-selector.html',
	styleUrl: './model-selector.scss',
})
export class ModelSelector {
	model = model.required<ModelSelection>();
	update = output<void>();

	disabled = input(false);
	placeholder = input('Select a model');
	/** Show the "?" (nothing selected) option. */
	allowNull = input(true);

	private readonly modelsConnector = inject(ModelsConnector);
	private readonly providersService = inject(ProvidersService);
	private readonly message = inject(NzMessageService);

	/** `GET /models` returns models that have a ModelVariant row, i.e. the pinned ones. */
	private readonly pinnedResource = resource({
		loader: () => this.modelsConnector.getAllModelsAndVariants(),
	});

	showAll = signal(false);
	/** Bumped to force a reload of the live model lists. */
	private readonly liveReloadToken = signal(0);
	/** Providers we could not reach while building the "see all" list. */
	liveErrors = signal<string[]>([]);
	pinning = signal(false);

	private readonly liveResource = resource({
		params: () =>
			this.showAll() ? { token: this.liveReloadToken() } : undefined,
		loader: () => this.loadLiveModels(),
	});

	/**
	 * Mirrors the external `model()` so that writes from the parent are reflected,
	 * while still letting us set the key locally (e.g. right after auto-pinning).
	 */
	selectedKey = linkedSignal<OptionKey>(() => {
		const selection = this.model();
		return selection === 'null' ? 'null' : `p:${selection.variantId}`;
	});

	loading = computed(
		() =>
			this.pinnedResource.isLoading() ||
			this.liveResource.isLoading() ||
			this.pinning(),
	);

	groups = computed<ProviderGroup[]>(() => {
		const groups = new Map<string, ProviderGroup>();
		const groupFor = (providerName: string) => {
			let group = groups.get(providerName);
			if (!group) {
				group = { providerName, options: [] };
				groups.set(providerName, group);
			}
			return group;
		};

		// Pinned models first, so a provider's group is ordered pinned-then-live.
		const pinnedNamesByProvider = new Map<number, Set<string>>();
		for (const pinnedModel of this.pinnedResource.value() ?? []) {
			for (const variant of pinnedModel.variants) {
				groupFor(variant.provider.name).options.push({
					key: `p:${variant.id}`,
					label: pinnedModel.name,
					pinned: true,
				});
				const names =
					pinnedNamesByProvider.get(variant.provider.id) ??
					new Set<string>();
				names.add(pinnedModel.name);
				pinnedNamesByProvider.set(variant.provider.id, names);
			}
		}

		if (this.showAll()) {
			for (const { provider, models } of this.liveResource.value() ?? []) {
				const alreadyPinned =
					pinnedNamesByProvider.get(provider.id) ?? new Set<string>();
				for (const raw of models) {
					if (alreadyPinned.has(raw.id)) continue;
					groupFor(provider.name).options.push({
						key: `l:${provider.id}:${raw.id}`,
						label: raw.id,
						pinned: false,
					});
				}
			}
		}

		return [...groups.values()];
	});

	private async loadLiveModels() {
		// `false` is essential: getProviders() defaults to initHealthCheck = true,
		// which overwrites the app-wide ping / auto-pin timer state.
		const providers = await this.providersService.getProviders(false);
		const candidates = providers.filter(
			(p) => p.isOpenAICompatible && p.baseUrl,
		);

		const results = await Promise.allSettled(
			candidates.map(async (provider) => ({
				provider,
				// `skip-errors` only suppresses the toast - eden still throws, hence allSettled.
				models: (await this.providersService.getAvailableModels(
					provider.id.toString(),
					[500],
				)) as ModelVariantRawApiResponse[] | null,
			})),
		);

		this.liveErrors.set(
			candidates
				.filter((_, i) => results[i].status === 'rejected')
				.map((p) => p.name),
		);

		return results.flatMap((result) =>
			result.status === 'fulfilled' && result.value.models
				? [{ provider: result.value.provider, models: result.value.models }]
				: [],
		);
	}

	toggleShowAll(showAll: boolean) {
		this.showAll.set(showAll);
		if (!showAll) this.liveErrors.set([]);
	}

	async onSelect(key: OptionKey) {
		if (key === 'null') {
			this.selectedKey.set('null');
			this.model.set('null');
			this.update.emit();
			return;
		}

		if (key.startsWith('l:')) {
			await this.pinAndSelect(key as `l:${number}:${string}`);
			return;
		}

		this.selectPinned(Number(key.slice(2)));
	}

	private selectPinned(variantId: number) {
		for (const pinnedModel of this.pinnedResource.value() ?? []) {
			const variant = pinnedModel.variants.find((v) => v.id === variantId);
			if (!variant) continue;
			this.selectedKey.set(`p:${variantId}`);
			this.model.set({
				modelId: pinnedModel.id,
				variantId,
				modelName: pinnedModel.name,
			});
			this.update.emit();
			return;
		}
	}

	/** Selecting a model the provider offers but we have not pinned yet pins it first. */
	private async pinAndSelect(key: `l:${number}:${string}`) {
		const previousKey = this.selectedKey();
		const separator = key.indexOf(':', 2);
		const providerId = Number(key.slice(2, separator));
		const modelNameId = key.slice(separator + 1);

		const entry = (this.liveResource.value() ?? []).find(
			(e) => e.provider.id === providerId,
		);
		const raw = entry?.models.find((m) => m.id === modelNameId);
		if (!entry || !raw) return;

		this.pinning.set(true);
		try {
			const variant = await this.providersService.pinModel(
				entry.provider,
				raw,
			);
			if (!variant) throw new Error('Pinning returned no model variant');

			this.pinnedResource.reload();
			this.liveReloadToken.update((t) => t + 1);
			this.selectedKey.set(`p:${variant.id}`);
			this.model.set({
				modelId: variant.modelId,
				variantId: variant.id,
				modelName: variant.model.name,
			});
			this.update.emit();
			this.message.success(`Pinned ${variant.model.name}`);
		} catch (error) {
			// The auto-pin timer may have pinned it between our list load and this click.
			if (this.errorMessage(error) === 'Model already exists') {
				this.pinnedResource.reload();
				this.liveReloadToken.update((t) => t + 1);
				await this.selectPinnedByName(providerId, modelNameId);
			} else {
				this.selectedKey.set(previousKey);
				this.message.error(this.pinErrorText(error));
			}
		} finally {
			this.pinning.set(false);
		}
	}

	private async selectPinnedByName(providerId: number, modelName: string) {
		const models = await this.modelsConnector.getAllModelsAndVariants();
		const pinnedModel = models.find((m) => m.name === modelName);
		const variant = pinnedModel?.variants.find(
			(v) => v.provider.id === providerId,
		);
		if (!pinnedModel || !variant) return;
		this.selectedKey.set(`p:${variant.id}`);
		this.model.set({
			modelId: pinnedModel.id,
			variantId: variant.id,
			modelName: pinnedModel.name,
		});
		this.update.emit();
	}

	private errorMessage(error: unknown) {
		return error instanceof Error
			? error.message
			: typeof error === 'object' && error && 'message' in error
				? String(error.message)
				: 'Unknown error';
	}

	private pinErrorText(error: unknown) {
		const message = this.errorMessage(error);
		if (message === 'Model max model len is 0 or undefined') {
			return 'The provider did not report a context length for this model. Pin it manually on the Providers page.';
		}
		return `Could not pin this model: ${message}`;
	}
}
