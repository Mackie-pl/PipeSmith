import { Component, computed, input, output } from '@angular/core';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { DataNode } from '../../../rete/custom-models/nodes/data-node';
import { FormsModule } from '@angular/forms';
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
import { ModelSelector } from '@admin/shared/components/model-selector/model-selector';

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
		ModelSelector,
	],
	templateUrl: './llm.html',
	styleUrl: './llm.scss',
})
export class Llm {
	nodeValue = input.required<DataNode>();

	update = output<void>();

	stopOptions = stopOptions;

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
