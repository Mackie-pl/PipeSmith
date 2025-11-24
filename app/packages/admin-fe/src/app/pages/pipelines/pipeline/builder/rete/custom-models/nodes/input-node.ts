import { ClassicPreset } from 'rete';
import { BaseNode } from './base-node';
import { CustomSocket } from '../custom-socket';
import { HandlerType, NodeData } from '../../types';
import type { StepPlain } from '@prismabox/Step';

export class InputNode extends BaseNode {
	override width = 180;
	override height = 150;
	// isEdited = signal<boolean>(false);
	override id = 'input-node';
	// _outputSchemaType: MainInputOutputTypes = 'none';
	// outputSchema?: Record<string, unknown>;
	// _inputSchemaType: MainInputOutputTypes = 'none';
	// inputSchema?: Record<string, unknown>;
	// socket: CustomSocket;
	constructor(dbData?: typeof StepPlain.static) {
		const socket = new CustomSocket('socket');
		super(HandlerType.ENTRY, 'Input', dbData, undefined, socket);
		// this.socket = socket;
		// setTimeout(() => {
		// 	socket.defined = true;
		// }, 1000);
		// this.addInput("exec", new ClassicPreset.Input(socket, "Exec", true));
		// this.addControl(
		//   "value",
		//   new ClassicPreset.InputControl("number", { initial: seconds })
		// );
		this.addOutput('schema', new ClassicPreset.Output(socket));
	}

	override execute(input: 'defined', forward: (output: 'schema') => void) {
		// const value = this.controls.value.value;
		setTimeout(
			() => {
				forward('schema');
			},
			//   value ? value * 1000 : 1000
		);
	}

	data(): {
		schema: NodeData;
	} {
		return {
			schema: {
				type: this._outputSchemaType,
				schema: this._outputSchema,
				entryNodeConnected: true,
				dbId: this.dbId,
				nodeId: this.id,
			},
		};
	}
}
