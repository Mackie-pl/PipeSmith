import {
	Component,
	ChangeDetectionStrategy,
	input,
	signal,
	effect,
	output,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzSelectModule } from 'ng-zorro-antd/select';
// import {
// 	Field,
// 	OutputSchema,
// 	OutputSchemaObject,
// 	OutputSchemaType,
// 	schemaFieldTypes,
// } from '../../../../output-schema.type';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import {
	Field,
	schemaFieldTypes,
} from '@admin/pages/scenarios/output-schema.type';

@Component({
	selector: 'app-output-schema-form',
	templateUrl: './output-schema-form.component.html',
	styleUrl: './output-schema-form.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		NzButtonModule,
		NzFormModule,
		NzSelectModule,
		FormsModule,
		NzInputModule,
		NzCheckboxModule,
		OutputSchemaFormComponent,
	],
})
export class OutputSchemaFormComponent {
	outputSchemaJSON = input<OutputSchemaObject | Field | null>();
	outputSchemaJSONChange = output<OutputSchemaObject | null>();
	path = input<string>('');
	parentName = input<string>('');

	fields = signal<Field[]>([]);

	schemaFieldTypes = schemaFieldTypes;

	constructor() {
		effect(() => {
			this.schemaToFields(this.outputSchemaJSON());
		});
	}

	schemaToFields(schema: OutputSchemaObject | Field | null | undefined) {
		const mapSchemaToField = ([key, value]: [string, OutputSchema]) => ({
			name: key,
			type: value.type,
			min: 'min' in value ? value.min : undefined,
			max: 'max' in value ? value.max : undefined,
			maxLength: 'maxLength' in value ? value.maxLength : undefined,
			minLength: 'minLength' in value ? value.minLength : undefined,
			enum: 'enum' in value ? value.enum : undefined,
			properties: 'properties' in value ? value.properties : undefined,
			required:
				typeof schemaRequired === 'boolean'
					? schemaRequired
					: schemaRequired.includes(key),
			items: 'items' in value ? value.items : undefined,
		});

		if (!schema) {
			return;
		}
		if ('name' in schema && schema.properties) {
			schema.properties = schema.properties || {};
			this.fields.set(
				Object.entries(schema.properties).map(mapSchemaToField),
			);
			return;
		}
		const schemaObj = schema || {
			type: 'object',
			properties: {},
			required: [],
		};
		const schemaProps: Record<string, OutputSchema> =
			'properties' in schemaObj && schemaObj.properties
				? schemaObj.properties
				: {};
		const schemaRequired =
			'required' in schemaObj && schemaObj.required
				? schemaObj.required
				: [];
		this.fields.set(Object.entries(schemaProps).map(mapSchemaToField));
	}

	addField() {
		// name should be "my field 1", "my field 2", "my field 3", etc. , depending what is available
		let name = 'my field';
		let i = 1;
		while (this.fields().some((field) => field.name === name)) {
			name = 'my field ' + i;
			i++;
		}
		this.fields.update((fields) => [
			...fields,
			{
				name: name,
				type: 'string',
			},
		]);
		this.emitSchemaChange();

		setTimeout(() => {
			const nameInput = document.querySelector(
				`input[name="name${this.fields().length - 1}${this.path()}"]`,
			);
			if (nameInput) {
				(nameInput as HTMLInputElement).select();
				(nameInput as HTMLInputElement).focus();
			}
		}, 100);
	}

	emitSchemaChange() {
		const schema = this.fieldsToSchema();
		console.log('schema', schema);
		this.outputSchemaJSONChange.emit(schema);
	}

	private fieldsToSchema(): OutputSchemaObject {
		const properties: Record<string, OutputSchema> = {};
		const required: string[] = [];

		this.fields().forEach((field) => {
			if (!field.name) return;

			let schemaField: OutputSchema;

			// Create type-specific schema objects
			switch (field.type) {
				case 'number':
					schemaField = {
						type: 'number',
						...(field.min !== undefined && { min: field.min }),
						...(field.max !== undefined && { max: field.max }),
					};
					break;
				case 'object':
					schemaField = {
						type: 'object',
						properties: field.properties || {},
						...(field.required && { required: [field.name] }),
					};
					break;
				case 'array':
					schemaField = {
						type: 'array',
						items: field.items || { type: 'string' },
					};
					break;
				case 'string':
					schemaField = {
						type: 'string',
						...(field.minLength !== undefined && {
							minLength: field.minLength,
						}),
						...(field.maxLength !== undefined && {
							maxLength: field.maxLength,
						}),
					};
					break;
				case 'boolean':
					schemaField = { type: 'boolean' };
					break;
				// case 'enum':
				// 	schemaField = {
				// 		type: 'enum',
				// 		enum: field.enum || [],
				// 	};
				// 	break;
				default:
					schemaField = { type: 'string' };
			}

			if (field.enum) {
				schemaField.enum = field.enum;
			}

			properties[field.name] = schemaField;

			if (field.required) {
				required.push(field.name);
			}
		});

		return {
			type: 'object',
			properties,
			required: required.length > 0 ? required : undefined,
		};
	}

	addEnumOption(field: Field) {
		field.enum = field.enum || [];
		field.enum.push('');
		this.emitSchemaChange();
	}

	removeEnumOption(field: Field, index: number) {
		field.enum?.splice(index, 1);
		this.emitSchemaChange();
	}
}
