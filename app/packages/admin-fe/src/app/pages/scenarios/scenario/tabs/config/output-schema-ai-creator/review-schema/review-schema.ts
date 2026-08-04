import { Component, computed, input } from '@angular/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import type { OutputSchema } from '@be/types/output-schema';

@Component({
	selector: 'app-review-schema',
	imports: [NzAlertModule],
	templateUrl: './review-schema.html',
	styleUrl: './review-schema.scss',
})
export class ReviewSchema {
	schema = input<OutputSchema | null>(null);
	repaired = input(false);
	convertedLocally = input(false);
	hadPreviousSchema = input(false);

	schemaJson = computed(() => {
		const schema = this.schema();
		return schema ? JSON.stringify(schema, null, 2) : '';
	});

	hasProperties = computed(() => {
		const schema = this.schema();
		if (!schema || !('properties' in schema)) return false;
		return Object.keys(schema.properties ?? {}).length > 0;
	});
}
