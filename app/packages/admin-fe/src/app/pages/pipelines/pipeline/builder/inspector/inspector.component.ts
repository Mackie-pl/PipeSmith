import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	signal,
	Signal,
	inject,
	resource,
	viewChild,
	ElementRef,
	output,
	OnDestroy,
	AfterViewInit,
	effect,
} from '@angular/core';
import { SPECIAL_NODE_IDS } from '../constants';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { FormsModule, NgForm } from '@angular/forms';
import { InputNode } from '../rete/custom-models/nodes/input-node';
import { OutputNode } from '../rete/custom-models/nodes/output-node';
import { NzCascaderModule, NzCascaderOption } from 'ng-zorro-antd/cascader';
import { ScenariosService } from '@admin/pages/scenarios/scenarios.service';
import { timeout, truncate } from '@admin/shared/utils/helpers';
import { NzMessageService } from 'ng-zorro-antd/message';
import { DataNode } from '../rete/custom-models/nodes/data-node';
import { IsDataPipe } from './pipes/is-data.pipe';
import { ModelsConnector } from '@admin/shared/services/models.connector';
import { HandlerType } from '../rete/types';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzFormModule } from 'ng-zorro-antd/form';
import { PromptTemplateDirective } from '../../../../../shared/validators/prompt-template.directive';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzCollapseModule } from 'ng-zorro-antd/collapse';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSliderModule } from 'ng-zorro-antd/slider';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzBadgeModule } from 'ng-zorro-antd/badge';

@Component({
	selector: 'app-inspector',
	imports: [
		NzSelectModule,
		FormsModule,
		NzCascaderModule,
		IsDataPipe,
		NzInputModule,
		NzAlertModule,
		NzFormModule,
		PromptTemplateDirective,
		NzTooltipModule,
		NzIconModule,
		NzCollapseModule,
		NzInputNumberModule,
		NzSliderModule,
		NzSwitchModule,
		NzBadgeModule,
	],
	templateUrl: './inspector.component.html',
	styleUrl: './inspector.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectorComponent implements AfterViewInit, OnDestroy {
	HandlerType = HandlerType;
	scenarioService = inject(ScenariosService);
	message = inject(NzMessageService);

	stopOptions = [
		{
			label: 'new line',
			value: '\n',
		},
		{
			label: 'space',
			value: ' ',
		},
		{
			label: 'tab',
			value: '\t',
		},
	];

	node = input.required<
		InputNode | OutputNode | DataNode | undefined | null
	>();
	modelsResponse = input<Awaited<
		ReturnType<ModelsConnector['getAllModelsAndVariants']>
	> | null>();
	update = output();
	loaded = output<string | null>();
	unloaded = output();

	scenarioResource = resource({
		params: () => ({
			enable: this.inputFromScenario() || this.outputFromScenario(),
		}),
		loader: ({ params }) => {
			if (!params.enable) return Promise.resolve([]);
			return this.scenarioService.getScenariosWithExamples();
		},
	});

	lastUpdate = signal<number>(Date.now());

	inputCascader = viewChild('inputCascader', {
		read: ElementRef,
	});
	outputCascader = viewChild('outputCascader', {
		read: ElementRef,
	});
	form = viewChild('ngForm', {
		read: NgForm,
	});
	inputFromScenario = signal<boolean>(false);
	outputFromScenario = signal<boolean>(false);
	inputFromScenarioOptions: Signal<NzCascaderOption[]> = computed(() => {
		console.log('AAA', this.scenarioResource.value());
		return (
			this.scenarioResource.value()?.map((scenario) => {
				return {
					value: scenario.id,
					label: truncate(scenario.name),
					children: scenario.examples.map((example) => {
						return {
							value: example.id,
							label: example.getPreview(20),
							isLeaf: true,
						};
					}),
				};
			}) ?? []
		);
	});

	modelOptions: Signal<NzCascaderOption[]> = computed(() => {
		const allModels = this.modelsResponse();
		if (!allModels) return [];
		console.log('allModels', allModels);
		return allModels.reduce((acc, model) => {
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
		}, [] as NzCascaderOption[]);
	});

	outputFromScenarioOptions: Signal<NzCascaderOption[]> = computed(() => {
		console.log('bbb1', this.scenarioResource.value());
		const x =
			this.scenarioResource.value()?.map((scenario) => {
				const haveSchema = !!scenario.expectedOutputType;
				return {
					value: scenario.id,
					label: truncate(scenario.name),
					children: [
						...(haveSchema
							? [
									{
										value: 'WHOLE',
										label: "USE THE SCENARIO'S SCHEMA",
										isLeaf: true,
									},
								]
							: []),
						...scenario.examples.map((example) => {
							return {
								value: example.id,
								label: example.getPreview(20),
								isLeaf: true,
							};
						}),
					],
				};
			}) ?? [];
		console.log('bbb2', x);
		return x;
	});

	title = computed(() => {
		if (this.node()?.id === SPECIAL_NODE_IDS.INPUT) {
			return 'Input';
		}
		if (this.node()?.id === SPECIAL_NODE_IDS.OUTPUT) {
			return 'Output';
		}
		return this.node()?.label;
	});

	advancedCount = computed(() => {
		if (this.lastUpdate() === 2137) return 0;
		const node = this.node();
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

	isInput = computed(() => this.node()?.id === SPECIAL_NODE_IDS.INPUT);
	isOutput = computed(() => this.node()?.id === SPECIAL_NODE_IDS.OUTPUT);
	isData = computed(
		() =>
			this.node()?.id !== SPECIAL_NODE_IDS.INPUT &&
			this.node()?.id !== SPECIAL_NODE_IDS.OUTPUT,
	);

	constructor() {
		effect(() => {
			this.loaded.emit(this.node()?.id || null);
		});
	}
	ngAfterViewInit(): void {
		console.log('form', this.form());
		this.form()?.form.markAsDirty();
	}

	ngOnDestroy(): void {
		this.unloaded.emit();
	}

	doUpdate() {
		this.update.emit();
		this.lastUpdate.set(Date.now());
	}

	async getInputFromScenario() {
		this.inputFromScenario.set(true);
		await timeout();
		this.inputCascader()?.nativeElement.click();
	}

	async getOutputFromScenario() {
		this.outputFromScenario.set(true);
		await timeout();
		this.outputCascader()?.nativeElement.click();
	}

	async getInputFromSlot() {
		// TODO
	}

	onInputFromScenarioChange(
		value: NzCascaderOption[],
		type: 'input' | 'output',
	) {
		const scenarios = this.scenarioResource.value();
		if (!scenarios) return;
		this.inputFromScenario.set(false);
		const node = this.node();
		if (!node) return;
		const fullObject = scenarios.find(
			(scenario) => scenario.id === value[0].value,
		);
		const example = fullObject?.examples.find(
			(example) => example.id === value[1].value,
		);
		console.log('example', example);
		if (!example) return;
		console.log('example2', example);
		const inputData = example.inputData;
		let text = '';
		let files = example.files;
		let JSONSchema: any = null;
		if (typeof inputData === 'string') {
			text = inputData;
		} else if (
			inputData &&
			inputData instanceof Object &&
			!Array.isArray(inputData) &&
			typeof inputData['text'] === 'string'
		) {
			text = inputData['text'];
		} else if (
			inputData &&
			inputData instanceof Object &&
			!Array.isArray(inputData)
		) {
			if (inputData['files'] && Object.keys(inputData).length === 1) {
				files = inputData['files'] as any[];
			} else {
				JSONSchema = inputData;
			}
		}
		const imageExtensions = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
		const allFilesAreImages = files.every((file) => {
			if (file.mimeType?.startsWith('image/')) return true;
			if (file.filename) {
				const extension = file.filename.split('.').pop();
				return extension && imageExtensions.includes(extension);
			}
			return false;
		});
		console.log('allFilesAreImages', allFilesAreImages);

		const key = type === 'input' ? 'inputSchemaType' : 'outputSchemaType';
		if (allFilesAreImages && text && !JSONSchema) node[key] = 'image-text';
		else if (allFilesAreImages && !text && !JSONSchema) node[key] = 'image';
		else if (!allFilesAreImages && text && !JSONSchema) node[key] = 'text';
		else if (!allFilesAreImages && !text && !JSONSchema) node[key] = 'none';
		else if (!allFilesAreImages && text && JSONSchema) node[key] = 'json';
		else if (!allFilesAreImages && !text && JSONSchema) node[key] = 'json';
		// this.node()?.inputs.input.value = example;
		this.message.create(
			'success',
			'Successfully set input type from scenario/example',
		);
	}

	onTitleChange(event: Event) {
		event.preventDefault();
		const node = this.node();
		if (!node) return;
		const el = event.target as HTMLSpanElement;
		node.label = el.textContent || '';
		el.blur();
		this.update.emit();
	}

	compareModel(
		a: { modelId: number; variantId: number } | null | 'null',
		b: { modelId: number; variantId: number } | null | 'null',
	) {
		if (a === 'null' || a === null) return b === 'null' || b === null;
		if (b === 'null' || b === null) return false;
		return a?.modelId === b?.modelId && a?.variantId === b?.variantId;
	}

	toggleConfig(key: keyof DataNode['handlerConfig'], defaultValue: any) {
		const node = this.node();
		if (!node || !('handlerConfig' in node)) return;
		if (node.handlerConfig[key] !== undefined) {
			node.handlerConfig[key] = undefined;
		} else {
			node.handlerConfig[key] = defaultValue;
		}
		console.log('node.handlerConfig', node.handlerConfig);
		this.doUpdate();
	}
}
