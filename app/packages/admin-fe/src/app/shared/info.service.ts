import { Injectable, resource } from '@angular/core';
import type { Info } from '@be/modules/info';
import { treaty } from '@elysiajs/eden';
import { inject } from '@angular/core';
import { EdenConfigService } from '@admin/shared/eden.config';
// service with angular resource
@Injectable({
	providedIn: 'root',
})
export class InfoService {
	edenConfig = inject(EdenConfigService);

	be = treaty<Info>(this.edenConfig.baseUrl, this.edenConfig.config);
	infoResource = resource({
		loader: async (params) => {
			const response = await this.be.info.get();
			if (!response.data) {
				throw new Error('Failed to fetch info');
			}
			return response.data;
		},
	});
	reloadInfo() {
		this.infoResource.reload();
	}
	constructor() {}
}
