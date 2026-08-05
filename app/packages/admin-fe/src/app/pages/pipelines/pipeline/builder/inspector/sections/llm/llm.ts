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

	compareAttachFiles(
		a: LLMHandlerConfig['attachFiles'] | undefined,
		b: LLMHandlerConfig['attachFiles'] | undefined,
	) {
		return (a ?? 'auto') == (b ?? 'auto');
	}

	compareImageDetail(
		a: LLMHandlerConfig['imageDetail'] | undefined,
		b: LLMHandlerConfig['imageDetail'] | undefined,
	) {
		return (a ?? 'auto') == (b ?? 'auto');
	}

	/** images are only attached in "auto" and "images" modes */
	sendsImages() {
		const mode = this.nodeValue().handlerConfig.attachFiles ?? 'auto';
		return mode === 'auto' || mode === 'images';
	}

	setAttachFiles(mode: NonNullable<LLMHandlerConfig['attachFiles']>) {
		const config = this.nodeValue().handlerConfig;
		// "auto" is the default - don't persist it
		config.attachFiles = mode === 'auto' ? undefined : mode;
		if (mode === 'none' || mode === 'documents') {
			config.imageDetail = undefined;
		}
		this.update.emit();
	}

	setImageDetail(detail: NonNullable<LLMHandlerConfig['imageDetail']>) {
		const config = this.nodeValue().handlerConfig;
		config.imageDetail = detail === 'auto' ? undefined : detail;
		this.update.emit();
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

	/** keys rendered inside the "Advanced" panel */
	private readonly advancedKeys = [
		'temperature',
		'maxTokens',
		'stop',
	] as const satisfies readonly (keyof LLMHandlerConfig)[];

	advancedCount = computed(() => {
		// if (this.lastUpdate() === 2137) return 0;
		const node = this.nodeValue();
		if (!node || !('handlerConfig' in node)) return 0;
		if (node.handlerType !== HandlerType.LLM) return 0;
		return this.advancedKeys.filter(
			(key) => node.handlerConfig[key] !== undefined,
		).length;
	});
}
