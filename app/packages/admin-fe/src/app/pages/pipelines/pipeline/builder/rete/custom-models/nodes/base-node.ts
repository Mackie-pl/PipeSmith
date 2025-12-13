import { ClassicPreset } from 'rete';
import { HandlerType, NodeEditedPropsKeys } from '../../types';
import type { StepPlain } from '@prismabox/Step';
import { signal, computed } from '@angular/core';
import { MainInputOutputTypes } from '@admin/types/types';
// import { CustomSocket } from '../custom-socket';
import { SchemaAnalyzer } from '@admin/shared/utils/schema-analyzer';
import type { OutputSchema } from '@be/types/output-schema';
import { CustomSocket } from '../custom-socket';

export class BaseNode extends ClassicPreset.Node<
	Record<string, CustomSocket>,
	Record<string, CustomSocket>
> {
	width = 180;
	height = 150;
	layout: { x: number; y: number } | null = null;
	// override id = 'input-node';
	dbId?: number;
	dbData?: typeof StepPlain.static & {
		dependsOn?: (typeof StepPlain.static & { id: number })[];
	};
	handlerType: HandlerType;
	editedProps = signal<string[]>([]);
	isEdited = computed(() => this.editedProps().length > 0);
	dependsOn?: (number | string)[];
	_outputSchemaType: MainInputOutputTypes = 'none';
	_outputSchema?: OutputSchema;
	_inputSchemaType: MainInputOutputTypes = 'none';
	_inputSchema?: OutputSchema;
	// _inputSocket?: CustomSocket;
	// _outputSocket?: CustomSocket;

	constructor(
		handlerType: HandlerType,
		name: string,
		dbData?: typeof StepPlain.static,
		// inputSocket?: CustomSocket,
		// outputSocket?: CustomSocket,
	) {
		super(name);
		// this._inputSocket = inputSocket;
		// this._outputSocket = outputSocket;
		this.dbId = dbData?.id;
		this.handlerType = handlerType;
		this.dbData = dbData;
	}

	set outputSchemaType(type: MainInputOutputTypes) {
		if (this.outputs.default)
			this.outputs.default.socket.defined = type !== 'none';
		// if (this._outputSocket) this._outputSocket.defined = type !== 'none';
		this._outputSchemaType = type;
		this.updateEditedState();
	}

	get outputSchemaType() {
		return this._outputSchemaType;
	}

	set inputSchemaType(type: MainInputOutputTypes) {
		// if (this._inputSocket) this._inputSocket.defined = type !== 'none';
		if (this.inputs.default)
			this.inputs.default.socket.defined = type !== 'none';

		this._inputSchemaType = type;
		this.updateEditedState();
	}

	get inputSchemaType() {
		return this._inputSchemaType;
	}

	getSchemaType(type: 'input' | 'output') {
		return type === 'input' ? this.inputSchemaType : this.outputSchemaType;
	}

	setSchemaType(type: 'input' | 'output', schemaType: MainInputOutputTypes) {
		if (type === 'input') {
			this.inputSchemaType = schemaType;
		} else {
			this.outputSchemaType = schemaType;
		}
	}

	getSchema(type: 'input' | 'output') {
		return type === 'input' ? this.inputSchema : this.outputSchema;
	}

	setSchema(type: 'input' | 'output', schema: OutputSchema | undefined) {
		if (type === 'input') {
			this.inputSchema = schema;
		} else {
			this.outputSchema = schema;
		}
	}

	get inputSchema() {
		return this._inputSchema;
	}

	set inputSchema(schema: OutputSchema | undefined) {
		this._inputSchema = schema;
		this.updateEditedState();
	}

	get outputSchema() {
		return this._outputSchema;
	}

	set outputSchema(schema: OutputSchema | undefined) {
		console.log('setting ', this);
		this._outputSchema = schema;
		this.updateEditedState();
	}

	updateEditedState(updatedPropsFromExtendingClass: string[] = []) {
		const editedProps: string[] = updatedPropsFromExtendingClass;
		if (!this.dbData) {
			editedProps.push(NodeEditedPropsKeys.NO_DB_DATA);
			this.editedProps.set(editedProps);
			return;
		}
		if (
			this.dbData.layout &&
			(this.layout?.x !== this.dbData.layout?.x ||
				this.layout?.y !== this.dbData.layout?.y)
		)
			editedProps.push(NodeEditedPropsKeys.LAYOUT);
		if (this.label !== this.dbData.name)
			editedProps.push(NodeEditedPropsKeys.NAME);
		if (this.handlerType !== this.dbData.handlerType)
			editedProps.push(NodeEditedPropsKeys.HANDLER_TYPE);
		const {
			inputSchema: inputSchemaFromDB,
			outputSchema: outputSchemaFromDB,
		} = this.dbData;
		const inputSchemaTypeFromDBFE =
			SchemaAnalyzer.BeIOSchemaToFeIOSchema(inputSchemaFromDB);
		const outputSchemaTypeFromDBFE =
			SchemaAnalyzer.BeIOSchemaToFeIOSchema(outputSchemaFromDB);

		if (
			this.inputSchemaType !== inputSchemaTypeFromDBFE.schemaType ||
			this.inputSchema !== inputSchemaTypeFromDBFE.JSONSchema
		)
			editedProps.push(NodeEditedPropsKeys.INPUT_SCHEMA);
		console.log(
			'OUTPUT_SCHEMA',
			this.outputSchemaType,
			outputSchemaTypeFromDBFE.schemaType,
		);
		if (
			this.outputSchemaType !== outputSchemaTypeFromDBFE.schemaType ||
			this.outputSchema !== outputSchemaTypeFromDBFE.JSONSchema
		)
			editedProps.push(NodeEditedPropsKeys.OUTPUT_SCHEMA);
		if (
			(this.dependsOn || [])
				.sort((a, b) => (a as number) - (b as number))
				.join(',') !==
			(this.dbData?.dependsOn || [])
				.sort((a, b) => a.id - b.id)
				.map((a) => a.id)
				.join(',')
		)
			editedProps.push('dependsOn');

		console.log(
			'edit',
			(this.dependsOn || [])
				.sort((a, b) => (a as number) - (b as number))
				.join(','),
			'ccc',
			(this.dbData?.dependsOn || [])
				.sort((a, b) => a.id - b.id)
				.map((a) => a.id)
				.join(','),
		);
		this.editedProps.set(editedProps);
		return this;
	}

	execute(input: any, forward: (output: any) => void) {}
}
