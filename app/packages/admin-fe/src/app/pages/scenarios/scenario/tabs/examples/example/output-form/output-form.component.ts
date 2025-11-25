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
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import type { JsonObject, JsonValue } from '@prisma/runtime/library';
import { Field, schemaFieldTypes } from '../../../../../output-schema.type';
import { ControlContainer, NgForm } from '@angular/forms';
import type {
	OutputSchema,
	OutputSchemaObject,
} from '@be/modules/examples/model';
interface fieldWithValue extends Field {
	value: JsonValue | undefined;
	nestedObj?: JsonObject;
	nestedSchema?: OutputSchemaObject;
}

@Component({
	selector: 'app-output-form',
	templateUrl: './output-form.component.html',
	styleUrl: './output-form.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	viewProviders: [{ provide: ControlContainer, useExisting: NgForm }],
	imports: [
		NzButtonModule,
		NzFormModule,
		NzSelectModule,
		FormsModule,
		NzInputModule,
		NzCheckboxModule,
		NzInputNumberModule,
		OutputFormComponent,
	],
})
export class OutputFormComponent {
	outputSchema = input<OutputSchemaObject | null | undefined>(null);
	outputJSON = input<JsonObject | null>();
	outputJSONChange = output<JsonValue | null>();
	path = input<string>('');
	parentName = input<string>('');

	fields = signal<fieldWithValue[]>([]);

	schemaFieldTypes = schemaFieldTypes;

	Infinity = Infinity;

	constructor() {
		effect(() => {
			this.schemaToFields(this.outputSchema(), this.outputJSON());
		});
	}

	schemaToFields(
		schema: OutputSchemaObject | Field | null | undefined,
		outputJSON: JsonObject | null | undefined,
	) {
		console.log('schemaToFields', schema);
		const mapSchemaToField = ([key, value]: [string, OutputSchema]) => {
			let v: JsonValue | undefined = undefined;
			if (outputJSON && key in outputJSON) {
				v = outputJSON[key];
			} else if (schemaRequired.includes(key)) {
				v =
					value.type === 'string'
						? ''
						: value.type === 'number'
							? undefined
							: null;
			}
			return {
				name: key,
				type: value.type,
				min: 'min' in value ? value.min : undefined,
				max: 'max' in value ? value.max : undefined,
				properties:
					'properties' in value ? value.properties : undefined,
				required: schemaRequired.includes(key),
				items: 'items' in value ? value.items : undefined,
				value: v,
				nestedSchema: 'properties' in value ? value : undefined,
				nestedObj: 'properties' in value ? {} : undefined,
			};
		};

		if (!schema) {
			return;
		}
		if ('name' in schema) {
			schema.properties = schema.properties || {};
			this.fields.set(
				Object.entries(schema.properties).map(mapSchemaToField),
			);
			return;
		}
		const schemaObj: OutputSchema = schema || {
			type: 'object',
			properties: {},
			required: [],
		};
		const schemaProps: Record<string, OutputSchema> =
			schemaObj.properties || {};
		const schemaRequired = schemaObj.required || [];
		this.fields.set(Object.entries(schemaProps).map(mapSchemaToField));
	}

	emitSchemaChange() {
		const json = this.fieldsToJSONData();
		console.log('schema', json);
		this.outputJSONChange.emit(json);
	}

	private fieldsToJSONData(): JsonValue {
		return this.fields().reduce(
			(acc, field) => {
				if (field.type === 'object') {
					acc[field.name] = this.fieldsToJSONData();
				} else {
					acc[field.name] = field.value;
				}
				return acc;
			},
			{} as Record<string, JsonValue | undefined>,
		);
	}
}
