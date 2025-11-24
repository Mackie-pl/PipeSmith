import { Injectable } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import type { Model } from '@be/modules/inference/models';
import { EdenConfigService } from '@admin/shared/eden.config';
import { inject } from '@angular/core';
@Injectable({
	providedIn: 'root',
})
export class ModelsConnector {
	edenConfig = inject(EdenConfigService);

	be = treaty<Model>(this.edenConfig.baseUrl, this.edenConfig.config);
	constructor() {}

	async getAllModelsAndVariants() {
		const response = await this.be.models.get();
		if (!response.data) {
			throw new Error('Failed to fetch models and variants');
		}
		return response.data;
	}
}
