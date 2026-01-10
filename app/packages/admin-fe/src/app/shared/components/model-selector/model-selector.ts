import { ModelsConnector } from '@admin/shared/services/models.connector';
import {
	Component,
	computed,
	inject,
	model,
	output,
	resource,
	Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzCascaderOption } from 'ng-zorro-antd/cascader';
import { NzSelectModule } from 'ng-zorro-antd/select';

@Component({
	selector: 'app-model-selector',
	imports: [NzSelectModule, FormsModule],
	templateUrl: './model-selector.html',
	styleUrl: './model-selector.scss',
})
export class ModelSelector {
	model = model.required<
		| {
				modelId: number;
				variantId: number;
				modelName: string;
		  }
		| 'null'
	>();
	update = output<void>();

	private readonly modelsConnector = inject(ModelsConnector);

	private readonly modelVariantsResource = resource({
		loader: () => this.modelsConnector.getAllModelsAndVariants(),
	});

	modelOptions: Signal<NzCascaderOption[]> = computed(() => {
		const allModels = this.modelVariantsResource.value();
		if (!allModels) return [];
		return allModels.reduce<NzCascaderOption[]>((acc, model) => {
			model.variants.forEach((variant, _, arr) => {
				const label =
					arr.length === 1
						? model.name
						: `${model.name} (${variant.provider.name})`;
				const value = {
					modelId: model.id,
					variantId: variant.id,
					modelName: model.name,
				};
				acc.push({
					value,
					label,
					isLeaf: true,
				});
			});
			return acc;
		}, []);
	});

	compareModel(
		a: { modelId: number; variantId: number } | null | 'null',
		b: { modelId: number; variantId: number } | null | 'null',
	) {
		if (a === 'null' || a === null) return b === 'null' || b === null;
		if (b === 'null' || b === null) return false;
		return a?.modelId === b?.modelId && a?.variantId === b?.variantId;
	}
}
