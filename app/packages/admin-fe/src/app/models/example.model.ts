import type { Example } from '@prisma/index';

// export class ExampleHelper {
// 	static getPreview(example?: Example, maxLength: number = Infinity) {
// 		if (!example) return '';
// 		let output = '';
// 		if (typeof example.inputData !== 'object')
// 			output = example.inputData.toString();
// 		else if (Array.isArray(example.inputData))
// 			output = example.inputData.join(', ');
// 		else if (example.inputData?.['text'])
// 			output = example.inputData['text'].toString();
// 		else if (example.inputData?.['json'])
// 			output = JSON.stringify(example.inputData['json']).toString();
// 		// add elipsis if needed
// 		if (output.length > maxLength)
// 			output = output.slice(0, maxLength) + '...';
// 		return output;
// 	}
// }

// export class ExampleHelper {
// 	static getPreview(example?: Example, maxLength: number = Infinity) {
// 		if (!example) return '';
// 		let output = '';
// 		if (typeof example.inputData !== 'object')
// 			output = example.inputData.toString();
// 		else if (Array.isArray(example.inputData))
// 			output = example.inputData.join(', ');
// 		else if (example.inputData?.['text'])
// 			output = example.inputData['text'].toString();
// 		else if (example.inputData?.['json'])
// 			output = JSON.stringify(example.inputData['json']).toString();
// 		// add ellipsis if needed
// 		if (output.length > maxLength)
// 			output = output.slice(0, maxLength) + '...';
// 		return output;
// 	}
// }

// Option 1: Composition approach - recommended
// export class ExampleObj {
// 	constructor(private data: Example) {}

// 	// Access all Example properties through getter
// 	get example(): Example {
// 		return this.data;
// 	}

// 	// Add your custom methods
// 	getPreview(maxLength: number = Infinity): string {
// 		return ExampleHelper.getPreview(this.data, maxLength);
// 	}

// 	// You can also proxy specific properties if needed
// 	get id() { return this.data.id; }
// 	get inputData() { return this.data.inputData; }
// 	// ... add other properties as needed
// }

// Option 2: Type intersection approach
// export type ExampleWithMethods = Example & {
// 	getPreview(maxLength?: number): string;
// };

// export function createExampleWithMethods(example: Example): ExampleWithMethods {
// 	return {
// 		...example,
// 		getPreview(maxLength: number = Infinity): string {
// 			if (!example) return '';
// 			let output = '';
// 			if (typeof example.inputData !== 'object')
// 				output = example.inputData.toString();
// 			else if (Array.isArray(example.inputData))
// 				output = example.inputData.join(', ');
// 			else if (example.inputData?.['text'])
// 				output = example.inputData['text'].toString();
// 			else if (example.inputData?.['json'])
// 				output = JSON.stringify(example.inputData['json']).toString();
// 			// add ellipsis if needed
// 			if (output.length > maxLength)
// 				output = output.slice(0, maxLength) + '...';
// 			return output;
// 		},
// 	};
// }

// Option 3: Class with Object.assign - closest to "extends" behavior
export class ExampleObj implements Example {
	constructor(example: Example) {
		// Copy all properties from the Example object to this instance
		Object.assign(this, example);
	}

	getPreview(maxLength: number = Infinity): string {
		if (!this) return '';
		let output = '';
		if (typeof this.inputData !== 'object')
			output = this.inputData.toString();
		else if (Array.isArray(this.inputData))
			output = this.inputData.join(', ');
		else if (this.inputData?.['text'])
			output = this.inputData['text'].toString();
		else if (this.inputData?.['json'])
			output = JSON.stringify(this.inputData['json']).toString();
		else if (this.inputData != null)
			output = JSON.stringify(this.inputData);
		// add ellipsis if needed
		if (output.length > maxLength)
			output = output.slice(0, maxLength) + '...';
		return output;
	}
}

// Type assertion to make TypeScript understand ExampleObj has all Example properties
export interface ExampleObj extends Example {}

// Option 4: Utility type approach - most type-safe
export interface ExampleMethods {
	getPreview(maxLength?: number): string;
}

export type ExampleClass = Example & ExampleMethods;

// export function createExampleClass(example: Example): ExampleClass {
// 	const obj = Object.create(Object.getPrototypeOf(example));
// 	Object.assign(obj, example);

// 	obj.getPreview = function(maxLength: number = Infinity): string {
// 		if (!this) return '';
// 		let output = '';
// 		if (typeof this.inputData !== 'object')
// 			output = this.inputData.toString();
// 		else if (Array.isArray(this.inputData))
// 			output = this.inputData.join(', ');
// 		else if (this.inputData?.['text'])
// 			output = this.inputData['text'].toString();
// 		else if (this.inputData?.['json'])
// 			output = JSON.stringify(this.inputData['json']).toString();
// 		// add ellipsis if needed
// 		if (output.length > maxLength)
// 			output = output.slice(0, maxLength) + '...';
// 		return output;
// 	};

// 	return obj as ExampleClass;
// }
