import { ClassicPreset } from 'rete';
import { BaseNode } from './base-node';
import { CustomSocket } from '../custom-socket';
import { HandlerType, NodeData } from '../../types';
import type { StepPlain } from '@prismabox/Step';
import { signal } from '@angular/core';
import { notEmpty } from '@admin/shared/utils/helpers';

export class OutputNode extends BaseNode {
	override width = 180;
	override height = 150;
	override id = 'output-node';
	entryNodeConnected = signal<boolean>(false);
	// _outputSchemaType: MainInputOutputTypes = 'none';
	// outputSchema?: Record<string, unknown>;
	// _inputSchemaType: MainInputOutputTypes = 'none';
	// inputSchema?: Record<string, unknown>;
	// isEdited = signal<boolean>(false);
	constructor(dbData?: typeof StepPlain.static) {
		const socket = new CustomSocket('default');
		super(HandlerType.EXIT, 'Output', dbData);

		// this.addInput("exec", new ClassicPreset.Input(socket, "Exec", true));
		// this.addControl(
		//   "value",
		//   new ClassicPreset.InputControl("number", { initial: seconds })
		// );
		this.addInput('default', new ClassicPreset.Input(socket));
	}

	// set inputSchemaType(type: MainInputOutputTypes) {
	// 	this._inputSchemaType = type;
	// 	this.isEdited.set(true);
	// }

	// get inputSchemaType() {
	// 	return this._inputSchemaType;
	// }

	// set outputSchemaType(type: MainInputOutputTypes) {
	// 	this._outputSchemaType = type;
	// 	this.isEdited.set(true);
	// }

	// get outputSchemaType() {
	// 	return this._outputSchemaType;
	// }

	override execute(
		input: 'outputs-input',
		forward: (output: 'outputs-input') => void,
	) {
		// const value = this.controls.value.value;
		setTimeout(
			() => {
				forward('outputs-input');
			},
			//   value ? value * 1000 : 1000
		);
	}

	data(inputs: { default?: NodeData | NodeData[] }): {
		default: NodeData;
	} {
		// Handle case where Rete.js passes schema as an array
		const schemaData = Array.isArray(inputs.default)
			? inputs.default[0]
			: inputs.default;

		this.entryNodeConnected.set(schemaData?.entryNodeConnected || false);

		this.dependsOn = Array.isArray(inputs.default)
			? inputs.default.map((s) => s.dbId || s.nodeId).filter(notEmpty)
			: [inputs.default?.dbId || inputs.default?.nodeId].filter(notEmpty);
		return {
			default: {
				type: this._outputSchemaType,
				schema: this._outputSchema,
				entryNodeConnected: schemaData?.entryNodeConnected || false,
				nodeId: this.id,
			},
		};
	}
}
