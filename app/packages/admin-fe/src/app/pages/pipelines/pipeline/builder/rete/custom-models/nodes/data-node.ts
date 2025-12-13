import { ClassicPreset } from 'rete';
import { BaseNode } from './base-node';
import { CustomSocket } from '../custom-socket';
import { HandlerType, NodeData } from '../../types';
import { notEmpty } from '@admin/shared/utils/helpers';
import type { HandlerConfig } from '@be/types/handler.config';
import { Step } from '../../../../../pipelines.service';

export class DataNode extends BaseNode {
	override width = 140;
	override height = 160;

	model:
		| {
				modelId: number;
				variantId: number;
				modelName: string;
				providerName: string;
		  }
		| 'null' = 'null';
	// promptTemplate?: string;
	handlerConfig: HandlerConfig = {};
	inputKeys: string[] = [];
	outputKeys: string[] = [];
	constructor(
		name: string,
		handlerType: HandlerType,
		dbData?: Step,
		modelData?: {
			modelId: number;
			variantId: number;
			modelName: string;
			providerName: string;
		},
	) {
		// TODO changing socket types later could help user by restricting connection types
		// const inputSocket = new CustomSocket('socket');
		// const outputSocket = new CustomSocket('socket');

		super(handlerType, name, dbData);

		this.updateInputOutputNodes();

		// const outputSockets: Record<string, CustomSocket> = {};
		// if (
		// 	this.outputSchemaType === 'json-multi-slot' &&
		// 	this.outputSchema &&
		// 	'properties' in this.outputSchema &&
		// 	this.outputSchema.properties
		// ) {
		// 	Object.entries(this.outputSchema.properties).forEach(([key]) => {
		// 		const socket = new CustomSocket('socket');
		// 		outputSockets[key] = socket;
		// 		this.addOutput(key, new ClassicPreset.Output(socket));
		// 	});
		// } else
		// 	this.addOutput(
		// 		'default',
		// 		new ClassicPreset.Output(new CustomSocket('socket')),
		// 	);

		// const inputSockets: Record<string, CustomSocket> = {};
		// if (
		// 	this.inputSchemaType === 'json-multi-slot' &&
		// 	this.inputSchema &&
		// 	'properties' in this.inputSchema &&
		// 	this.inputSchema.properties
		// ) {
		// 	Object.entries(this.inputSchema.properties).forEach(([key]) => {
		// 		const socket = new CustomSocket('socket');
		// 		inputSockets[key] = socket;
		// 		this.addInput(key, new ClassicPreset.Input(socket));
		// 	});
		// } else
		// 	this.addInput(
		// 		'default',
		// 		new ClassicPreset.Input(new CustomSocket('socket')),
		// 	);
		// this.addInput('schema', new ClassicPreset.Input( new CustomSocket('socket')));

		this.model = modelData || 'null';

		this.handlerConfig = { ...(dbData?.handlerConfig || {}) };
	}

	// based on schema & type, update input/output nodes if something changes
	// i/o keys should be default or JSON key
	updateInputOutputNodes() {
		this.updateSelectedSideNodes('input');
		this.updateSelectedSideNodes('output');
	}

	private updateSelectedSideNodes(side: 'input' | 'output') {
		const schemaType =
			side === 'input' ? this.inputSchemaType : this.outputSchemaType;
		const schema = side === 'input' ? this.inputSchema : this.outputSchema;
		const keysNeeded =
			schemaType === 'json-multi-slot' &&
			schema &&
			'properties' in schema &&
			schema.properties
				? Object.keys(schema.properties)
				: ['default'];

		const keysToAdd = keysNeeded.filter(
			(key) => !this[`${side}Keys`].includes(key),
		);
		keysToAdd.forEach((key) => {
			const socket = new CustomSocket('socket');
			const isInput = side === 'input';
			if (isInput) this.addInput(key, new ClassicPreset.Input(socket));
			else this.addOutput(key, new ClassicPreset.Output(socket));
		});
		const keysToRemove = this[`${side}Keys`].filter(
			(key) => !keysNeeded.includes(key),
		);
		keysToRemove.forEach((key) => {
			const methodName =
				side === 'input' ? 'removeInput' : 'removeOutput';
			this[methodName](key);
		});
	}

	override execute(
		input: 'inputs-output',
		forward: (output: 'inputs-output') => void,
	) {
		// const value = this.controls.value.value;
		setTimeout(
			() => {
				forward('inputs-output');
			},
			//   value ? value * 1000 : 1000
		);
	}

	data(inputs: { default?: NodeData | NodeData[] }): {
		default: NodeData;
	} {
		const schemaData = Array.isArray(inputs.default)
			? inputs.default[0]
			: inputs.default;
		this.dependsOn = Array.isArray(inputs.default)
			? inputs.default.map((s) => s.dbId).filter(notEmpty)
			: [inputs.default?.dbId].filter(notEmpty);
		return {
			default: {
				type: this._outputSchemaType,
				schema: this._outputSchema,
				entryNodeConnected: schemaData?.entryNodeConnected || false,
				dbId: this?.dbId,
				nodeId: this?.id,
			},
		};
	}

	override updateEditedState() {
		const updatedProps: string[] = [];
		if (this.dbData) {
			if (this.model === 'null') {
				// if (this.dbData.modelId !== null) updatedProps.push('model');
				if (this.dbData.modelVariantId !== null)
					updatedProps.push('model');
			} else {
				if (this.model.variantId !== this.dbData.modelVariantId)
					updatedProps.push('model');
			}

			const propsToCheck = [
				'promptTemplate',
				'maxTokens',
				'temperature',
				'stop',
			] as const;

			propsToCheck.forEach((prop) => {
				if (!this.dbData) return;
				if (
					JSON.stringify(this.handlerConfig[prop]) !==
					JSON.stringify(this.dbData.handlerConfig?.[prop])
				)
					updatedProps.push(prop);
			});
		}

		return super.updateEditedState(updatedProps);
	}
}

export function ensureDataNode(node: unknown): DataNode | null {
	if (node instanceof DataNode) return node;
	return null;
}
