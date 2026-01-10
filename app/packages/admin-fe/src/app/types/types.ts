export type MainInputOutputTypes =
	| 'image'
	| 'text'
	| 'video'
	| 'audio'
	| 'enum'
	| 'image-text'
	| 'json'
	| 'json-multi-slot'
	| 'none';

export class BeError extends Error {
	code: number;
	constructor(
		code: number,
		errorObj: { message?: string | undefined } | string,
	) {
		// Need to pass `options` as the second parameter to install the "cause" property.
		if (typeof errorObj === 'string') {
			super(errorObj, { cause: code });
		} else {
			super(errorObj.message || 'Unknown error', { cause: code });
		}
		this.code = code;
	}
}

export type ModelSelection =
	| { modelId: number; variantId: number; modelName: string }
	| 'null';
