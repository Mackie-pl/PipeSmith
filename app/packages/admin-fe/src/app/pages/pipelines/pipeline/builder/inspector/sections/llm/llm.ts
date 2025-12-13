import { Component, computed, input, output, Signal } from '@angular/core';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { DataNode } from '../../../rete/custom-models/nodes/data-node';
import { FormsModule } from '@angular/forms';
import { NzCascaderOption } from 'ng-zorro-antd/cascader';
import { ModelsConnector } from '@admin/shared/services/models.connector';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCollapseModule } from 'ng-zorro-antd/collapse';
import { NzSliderModule } from 'ng-zorro-antd/slider';
import { PromptTemplateDirective } from '@admin/shared/validators/prompt-template.directive';
import { stopOptions } from '../../constants';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { HandlerType } from '../../../rete/types';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import type { LLMHandlerConfig } from '@be/types/handler.config';

@Component({
	selector: 'app-llm',
	imports: [
		FormsModule,
		NzFormModule,
		NzSelectModule,
		NzIconModule,
		NzCollapseModule,
		NzSliderModule,
		PromptTemplateDirective,
		NzBadgeModule,
		NzSwitchModule,
		NzInputModule,
		NzInputNumberModule,
	],
	templateUrl: './llm.html',
	styleUrl: './llm.scss',
})
export class Llm {
	nodeValue = input.required<DataNode>();
	modelsResponse = input.required<
		| Awaited<ReturnType<ModelsConnector['getAllModelsAndVariants']>>
		| null
		| undefined
	>();

	update = output<void>();

	stopOptions = stopOptions;

	modelOptions: Signal<NzCascaderOption[]> = computed(() => {
		const allModels = this.modelsResponse();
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

	compareSchemaType(
		a: LLMHandlerConfig['schemaType'] | undefined,
		b: LLMHandlerConfig['schemaType'] | undefined,
	) {
		return a == b;
	}

	toggleConfig<T extends keyof DataNode['handlerConfig']>(
		key: T,
		defaultValue: DataNode['handlerConfig'][T],
	) {
		const node = this.nodeValue();
		if (!node || !('handlerConfig' in node)) return;
		if (node.handlerConfig[key] !== undefined) {
			node.handlerConfig[key] = undefined;
		} else {
			node.handlerConfig[key] = defaultValue;
		}
		this.update.emit();
	}

	advancedCount = computed(() => {
		// if (this.lastUpdate() === 2137) return 0;
		const node = this.nodeValue();
		if (!node || !('handlerConfig' in node)) return 0;
		let count = Object.keys(node.handlerConfig)
			.filter((key) => !key.startsWith('_'))
			.filter(
				(key) =>
					node.handlerConfig[
						key as keyof typeof node.handlerConfig
					] !== undefined,
			).length;
		if (node.handlerType === HandlerType.LLM) count--; // template is not an advanced option
		return count;
	});
}
