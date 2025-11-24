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
		const inputSocket = new CustomSocket('socket');
		const outputSocket = new CustomSocket('socket');

		super(handlerType, name, dbData, inputSocket, outputSocket);
		// this.addInput("exec", new ClassicPreset.Input(socket, "Exec", true));
		// this.addControl(
		//   "value",
		//   new ClassicPreset.InputControl("number", { initial: seconds })
		// );
		this.addOutput('schema', new ClassicPreset.Output(outputSocket));
		this.addInput('schema', new ClassicPreset.Input(inputSocket));
		this.model = modelData || 'null';

		this.handlerConfig = { ...(dbData?.handlerConfig || {}) };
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

	data(inputs: { schema?: NodeData | NodeData[] }): {
		schema: NodeData;
	} {
		const schemaData = Array.isArray(inputs.schema)
			? inputs.schema[0]
			: inputs.schema;
		this.dependsOn = Array.isArray(inputs.schema)
			? inputs.schema.map((s) => s.dbId).filter(notEmpty)
			: [inputs.schema?.dbId].filter(notEmpty);
		return {
			schema: {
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

		super.updateEditedState(updatedProps);
	}
}

export function ensureDataNode(node: unknown): DataNode | null {
	if (node instanceof DataNode) return node;
	return null;
}
