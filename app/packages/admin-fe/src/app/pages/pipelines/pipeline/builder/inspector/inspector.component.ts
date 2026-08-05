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
import {
	ScenariosService,
	ScenarioWithExamples,
} from '@admin/pages/scenarios/scenarios.service';
import { timeout, truncate } from '@admin/shared/utils/helpers';
import { NzMessageService } from 'ng-zorro-antd/message';
import { DataNode } from '../rete/custom-models/nodes/data-node';
import { IsDataPipe } from './pipes/is-data.pipe';
import { HandlerType } from '../rete/types';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzFormModule } from 'ng-zorro-antd/form';
import { Llm } from './sections/llm/llm';
import { TagsMultiStringInput } from '@admin/shared/components/tags-multi-string-input/tags-multi-string-input';
import { isEnum, isObject, isOutputSchema } from '@admin/pages/scenarios/output-schema.type';
import { ioTypeOptions } from './constants';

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
		TagsMultiStringInput,
		Llm,
	],
	templateUrl: './inspector.component.html',
	styleUrl: './inspector.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectorComponent implements AfterViewInit, OnDestroy {
	HandlerType = HandlerType;
	scenarioService = inject(ScenariosService);
	message = inject(NzMessageService);

	ioTypeOptions = ioTypeOptions;

	node = input.required<
		InputNode | OutputNode | DataNode | undefined | null
	>();
	update = output();
	loaded = output<string | null>();
	unloaded = output();
	getSchemaFromSlot = output<'input' | 'output'>();

	scenarioResource = resource({
		params: () => ({
			enable: this.inputFromScenario() || this.outputFromScenario(),
		}),
		loader: ({ params }) => {
			if (!params.enable) return Promise.resolve([]);
			return this.scenarioService.getScenariosWithExamples();
		},
	});

	// lastUpdate = signal<number>(Date.now());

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

	ioFromScenarioOptions: Signal<NzCascaderOption[]> = computed(
		() =>
			this.scenarioResource
				.value()
				?.map((scenario) => {
					const haveSchema = !!scenario.expectedOutputType;
					const arrWithSchema = [
						{
							value: 'WHOLE',
							label: "USE THE SCENARIO'S SCHEMA",
							isLeaf: true,
						},
					];
					return {
						value: scenario.id,
						label: truncate(scenario.name),
						children: [
							...(haveSchema ? arrWithSchema : []),
							...scenario.examples.map((example) => {
								return {
									value: example.id,
									label: example.getPreview(20),
									isLeaf: true,
								};
							}),
						],
					} as NzCascaderOption;
				})
				.map((obj) => ({ ...obj, disabled: !obj.children?.length })) ??
			[],
	);

	title = computed(() => {
		if (this.node()?.id === SPECIAL_NODE_IDS.INPUT) {
			return 'Input';
		}
		if (this.node()?.id === SPECIAL_NODE_IDS.OUTPUT) {
			return 'Output';
		}
		return this.node()?.label;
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
		this.form()?.form.markAsDirty();
	}

	ngOnDestroy(): void {
		this.unloaded.emit();
	}

	// doUpdate() {
	// 	this.update.emit();
	// 	// this.lastUpdate.set(Date.now());
	// }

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

	async getFromSlot(type: 'input' | 'output') {
		this.getSchemaFromSlot.emit(type);
	}

	onInputSchemaTypeChange() {
		const node = this.node();
		if (!node) return;
		const type = node.inputSchemaType;
		if (!type) return;
		if (type === 'enum') {
			if (!node.inputSchema) {
				node.inputSchema = {
					type: 'string',
					enum: [],
				};
			}
		}
	}

	private onUseScenarioSchema(
		scenario: ScenarioWithExamples,
		type: 'input' | 'output',
	) {
		if (!scenario) return;
		const node = this.node();
		if (!node) return;
		const schema = scenario.expectedOutputType;
		if (!schema) return;
		const typeKey =
			type === 'input' ? 'inputSchemaType' : 'outputSchemaType';
		const objKey = type === 'input' ? 'inputSchema' : 'outputSchema';

		switch (schema) {
			case 'STRING':
				node[typeKey] = 'text';
				break;
			case 'JSON':
				node[typeKey] = 'json';
				break;
			case 'ENUM':
				node[typeKey] = 'enum';
				// Guarded rather than truthiness-checked: the backend returns the
				// stored schema as-is now, so a present value is not necessarily a
				// parseable OutputSchema.
				if (isOutputSchema(scenario.expectedOutputSchema))
					node[objKey] = scenario.expectedOutputSchema;
				break;
		}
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
		if (!example && fullObject) {
			this.onUseScenarioSchema(fullObject, type);
			return;
		}
		const inputData = example?.inputData;
		let text = '';
		let files = example?.files || [];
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

	isEnum = isEnum;
	isObject = isObject;
}
