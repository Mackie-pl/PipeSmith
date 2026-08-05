import {
	effect,
	inject,
	Injectable,
	model,
	signal,
	untracked,
} from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { Provider as ProviderBE } from '@be/modules/inference/providers';
import type {
	ProviderInputCreate,
	ProviderInputUpdate,
} from '@prismabox/Provider';
import { EdenConfigService } from '@admin/shared/eden.config';
import {
	updateItemInArrSignal,
	updateOrCreateItemInArrSignal,
} from '@admin/shared/utils/signal-utils';
import { interval } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import type {
	ModelVariantRawApiResponse,
	pinModelBody,
} from '@be/modules/inference/providers/model';
import { decimalToMNanoDollars as decimalToNanoDollars } from '@admin/shared/utils/currency';
@Injectable({
	providedIn: 'root',
})
export class ProvidersService {
	private providersToHealthCheck = signal<
		{
			id: number;
			interval: number;
			lastChecked: number;
			isChecking: boolean;
		}[]
	>([]);
	private providersToModelsCountCheck = signal<
		{
			id: number;
			interval: number;
			lastChecked: number;
			isChecking: boolean;
		}[]
	>([]);
	public providersState = signal<
		{
			id: number;
			isRunning?: boolean;
			modelsCount?: number;
			lastRunningCheck?: number;
			lastModelsCountCheck?: number;
		}[]
	>([]);

	private edenConfig = inject(EdenConfigService);

	private be = treaty<ProviderBE>(
		this.edenConfig.baseUrl,
		this.edenConfig.config,
	);
	constructor() {
		effect(() => {
			const t = this.intervalSignal();
			console.log('ttt', t);
			untracked(() => this.checkProviders(t));
		});
	}

	intervalSignal = toSignal(interval(1000));

	initHealthCheck(providers: ProviderWithModels[]) {
		console.log('initHealthCheck', providers);
		const providersToHealthCheck = providers
			.filter((p) => p.pingInterval)
			.map((p) => ({
				...p,
				interval: p.pingInterval || 5,
				lastChecked: 0,
				isChecking: false,
			}));

		this.providersToHealthCheck.set(providersToHealthCheck);

		const providersToModelsCountCheck = providers
			.filter((p) => p.autoPin)
			.map((p) => ({
				...p,
				interval: p.autoPinInterval || 5,
				lastChecked: 0,
				isChecking: false,
			}));

		this.providersToModelsCountCheck.set(providersToModelsCountCheck);
	}

	private checkProviders(_: number | undefined) {
		this.providersToHealthCheck().forEach(async (provider) => {
			if (
				!provider.isChecking &&
				Date.now() - provider.lastChecked > provider.interval * 1000
			) {
				updateItemInArrSignal(
					this.providersToHealthCheck,
					{ isChecking: true },
					provider.id,
				);
				const isRunning = await this.checkIfProviderIsRunning(
					provider.id.toString(),
				);
				updateItemInArrSignal(
					this.providersToHealthCheck,
					{ lastChecked: Date.now(), isChecking: false },
					provider.id,
				);
				updateOrCreateItemInArrSignal(this.providersState, {
					id: provider.id,
					isRunning,
					lastRunningCheck: Date.now(),
				});
				console.log('providersState', this.providersState());
			}
		});
		this.providersToModelsCountCheck().forEach(async (provider) => {
			if (
				!provider.isChecking &&
				Date.now() - provider.lastChecked > provider.interval * 1000
			) {
				console.log('Checking models count', provider);
				updateItemInArrSignal(
					this.providersToModelsCountCheck,
					{ isChecking: true },
					provider.id,
				);
				const modelsCount = (
					await this.autoPinModels(provider.id.toString())
				)?.length;
				updateItemInArrSignal(
					this.providersToModelsCountCheck,
					{ lastChecked: Date.now(), isChecking: false },
					provider.id,
				);
				updateItemInArrSignal(
					this.providersState,
					{ modelsCount, lastModelsCountCheck: Date.now() },
					provider.id,
				);
			}
		});
	}

	async getProviders(initHealthCheck = true) {
		const response = await this.be.providers['with-models-count'].get();
		if (!response.data) {
			throw new Error('Failed to fetch providers');
		}
		console.log('getProviders', initHealthCheck, response.data);
		if (initHealthCheck) {
			this.initHealthCheck(response.data);
		}
		return response.data;
	}

	async getProvider(id: string, initHealthCheck = true) {
		const response = await this.be.providers.item({ id }).get();
		if (!response.data) {
			throw new Error('Failed to fetch provider');
		}
		if (initHealthCheck) {
			this.initHealthCheck([response.data]);
		}
		return response.data;
	}

	async addNewProvider(name: string) {
		const response = await this.be.providers.post({ name });
		if (!response.data) {
			throw new Error('Failed to add new provider');
		}
		return response.data;
	}

	async addNewProviderWithData(data: typeof ProviderInputCreate.static) {
		const response = await this.be.providers.post(data);
		if (!response.data) {
			throw new Error('Failed to add new provider');
		}
		return response.data;
	}

	async updateProvider(
		id: string,
		data: typeof ProviderInputUpdate.static & { id?: number },
	) {
		const payload = { ...data };
		delete payload.id;
		const response = await this.be.providers.item({ id }).put(payload);
		if (!response.data) {
			throw new Error('Failed to update provider');
		}
		return response.data;
	}

	async deleteProvider(id: string) {
		const response = await this.be.providers.item({ id }).delete();
		if (!response.data) {
			throw new Error('Failed to delete provider');
		}
		return response.data;
	}

	async checkIfProviderIsRunning(id: string) {
		const response = await this.be.providers
			.item({ id })
			.ping.get({ headers: { 'skip-errors': '500' } });
		return !!response?.data?.['200'];
	}

	async getAvailableModels(id: string, skipErrors?: number[]) {
		const response = await this.be.providers.item({ id }).models.get(
			skipErrors
				? { headers: { 'skip-errors': skipErrors.join(',') } }
				: undefined,
		);
		return response.data;
	}

	async autoPinModels(id: string) {
		const response = await this.be.providers
			.item({ id })
			[
				'models-auto-pin'
			].post(undefined, { headers: { 'skip-errors': '500' } });
		return response.data;
	}

	async unpinModel(id: string, modelProvidedId: number) {
		const response = await this.be.providers
			.item({ id })
			.models({ modelProvidedId })
			.delete();
		return response.data;
	}

	async pinModel(
		provider: Pick<Provider, 'id' | 'isLocal' | 'defaultMaxModelLen'>,
		modelData: ModelVariantRawApiResponse,
	) {
		const maxModelLen =
			modelData.max_model_len ||
			modelData.context_length ||
			provider.defaultMaxModelLen ||
			0;
		if (!maxModelLen) {
			throw new Error('Model max model len is 0 or undefined');
		}
		let isFree = provider.isLocal;
		let costProfile: pinModelBody['costProfile'] | undefined = undefined;
		if (modelData.pricing) {
			costProfile = {
				prompt: decimalToNanoDollars(modelData.pricing.prompt),
				completion: decimalToNanoDollars(modelData.pricing.completion),
				request: decimalToNanoDollars(modelData.pricing.request),
				image: decimalToNanoDollars(modelData.pricing.image),
				audio: decimalToNanoDollars(modelData.pricing.audio),
				webSearch: decimalToNanoDollars(modelData.pricing.web_search),
				internalReasoning: decimalToNanoDollars(
					modelData.pricing.internal_reasoning,
				),
			};
			isFree = Object.values(modelData.pricing).every((v) => v === '0');
		}
		const payload: pinModelBody = {
			modelNameId: modelData.id,
			inputModalities: modelData.architecture?.input_modalities,
			outputModalities: modelData.architecture?.output_modalities,
			supportedParameters: modelData.supported_parameters,
			maxModelLen,
			costProfile,
			isFree,
		};
		const response = await this.be.providers
			.item({ id: provider.id.toString() })
			.models.post(payload);
		return response.data;
	}
}

export type ProviderWithModels = Awaited<
	ReturnType<ProvidersService['getProviders']>
>[number];

export type Provider = Awaited<ReturnType<ProvidersService['getProvider']>>;
