import { ClassicPreset } from 'rete';

// this can be instantiated for every input/output, but name must be the same to be able to connect

export class CustomSocket extends ClassicPreset.Socket {
	defined = false;
	constructor(name: string, defined?: boolean) {
		super(name);
		this.defined = defined || false;
	}
}
