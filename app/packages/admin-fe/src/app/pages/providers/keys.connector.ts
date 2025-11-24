import { inject, Injectable } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { Key } from '@be/modules/inference/keys';
import { EdenConfigService } from '@admin/shared/eden.config';

@Injectable({
	providedIn: 'root',
})
export class KeysConnector {
	private edenConfig = inject(EdenConfigService);

	private be = treaty<Key>(this.edenConfig.baseUrl, this.edenConfig.config);

	async addKey(providerId: number, name: string, apiKey: string) {
		const response = await this.be.keys.post({ providerId, name, apiKey });
		if (!response.data) {
			throw new Error('Failed to add new provider');
		}
		return response.data;
	}

	async deleteKey(keyId: number) {
		const response = await this.be.keys({ keyId }).delete();
		if (!response.data) {
			throw new Error('Failed to delete key');
		}
		return response.data;
	}
}
