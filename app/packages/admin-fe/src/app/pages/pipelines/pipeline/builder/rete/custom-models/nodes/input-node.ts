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
		const socket = new CustomSocket('default');
		super(HandlerType.ENTRY, 'Input', dbData);
		// this.socket = socket;
		// setTimeout(() => {
		// 	socket.defined = true;
		// }, 1000);
		// this.addInput("exec", new ClassicPreset.Input(socket, "Exec", true));
		// this.addControl(
		//   "value",
		//   new ClassicPreset.InputControl("number", { initial: seconds })
		// );
		this.addOutput('default', new ClassicPreset.Output(socket));
	}

	override execute(input: 'defined', forward: (output: 'default') => void) {
		// const value = this.controls.value.value;
		setTimeout(
			() => {
				forward('default');
			},
			//   value ? value * 1000 : 1000
		);
	}

	data(): {
		default: NodeData;
	} {
		return {
			default: {
				type: this._outputSchemaType,
				schema: this._outputSchema,
				entryNodeConnected: true,
				dbId: this.dbId,
				nodeId: this.id,
			},
		};
	}
}
