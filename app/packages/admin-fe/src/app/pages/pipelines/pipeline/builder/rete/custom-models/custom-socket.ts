import { ClassicPreset } from 'rete';

export class CustomSocket extends ClassicPreset.Socket {
	defined = false;
	constructor(name: string) {
		super(name);
	}
}
