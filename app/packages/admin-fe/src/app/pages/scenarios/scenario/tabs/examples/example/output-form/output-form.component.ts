import {
	Component,
	ChangeDetectionStrategy,
	input,
	signal,
	effect,
	output,
	untracked,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzIconModule } from 'ng-zorro-antd/icon';
import type { JsonObject, JsonValue } from '@prisma/runtime/library';
import { Field, schemaFieldTypes } from '../../../../../output-schema.type';
import { ControlContainer, NgForm } from '@angular/forms';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';

interface fieldWithValue extends Field {
	value: JsonValue | undefined;
	/** the raw schema node this field was built from */
	schema: OutputSchema;
	/** schema of a single item, for `array` fields */
	itemsSchema?: OutputSchema;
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
		NzIconModule,
		OutputFormComponent,
	],
})
export class OutputFormComponent {
	outputSchema = input<OutputSchemaObject | null | undefined>(null);
	outputJSON = input<JsonObject | null | undefined>();
	outputJSONChange = output<JsonObject | null>();
	path = input<string>('');
	parentName = input<string>('');

	fields = signal<fieldWithValue[]>([]);

	schemaFieldTypes = schemaFieldTypes;

	Infinity = Infinity;

	/** serialized form of the last value we emitted, to ignore our own echo */
	private lastEmitted: string | null = null;

	constructor() {
		effect(() => {
			const schema = this.outputSchema();
			const outputJSON = this.outputJSON();
			// the parent feeds our own emission straight back in through
			// [(outputJSON)]; rebuilding the fields on that would throw away
			// what the user is currently typing
			if (JSON.stringify(outputJSON ?? null) === this.lastEmitted) return;
			untracked(() => this.schemaToFields(schema, outputJSON));
		});
	}

	schemaToFields(
		schema: OutputSchemaObject | null | undefined,
		outputJSON: JsonObject | null | undefined,
	) {
		if (!schema) {
			this.fields.set([]);
			return;
		}

		const schemaProps: Record<string, OutputSchema> =
			schema.properties || {};
		const schemaRequired = schema.required || [];

		this.fields.set(
			Object.entries(schemaProps).map(([key, value]) => {
				const required = schemaRequired.includes(key);
				let v: JsonValue | undefined = undefined;
				if (outputJSON && key in outputJSON) {
					v = outputJSON[key] as JsonValue;
				} else if (required) {
					v = this.defaultValueFor(value);
				}
				return {
					name: key,
					type: value.type,
					min: 'min' in value ? value.min : undefined,
					max: 'max' in value ? value.max : undefined,
					properties:
						'properties' in value ? value.properties : undefined,
					required,
					items: 'items' in value ? value.items : undefined,
					itemsSchema: 'items' in value ? value.items : undefined,
					enum: 'enum' in value ? value.enum : undefined,
					value: v,
					schema: value,
				} satisfies fieldWithValue;
			}),
		);
	}

	emitSchemaChange() {
		const json = this.fieldsToJSONData();
		this.lastEmitted = JSON.stringify(json);
		this.outputJSONChange.emit(json);
	}

	/** a nested object/array child produced a new value for `field` */
	onNestedChange(field: fieldWithValue, value: JsonObject | null) {
		field.value = value;
		this.emitSchemaChange();
	}

	asObject(value: JsonValue | undefined): JsonObject | null {
		return value && typeof value === 'object' && !Array.isArray(value)
			? (value as JsonObject)
			: null;
	}

	asObjectSchema(
		schema: OutputSchema | undefined,
	): OutputSchemaObject | null {
		return schema && schema.type === 'object'
			? (schema as OutputSchemaObject)
			: null;
	}

	arrayItems(field: fieldWithValue): JsonValue[] {
		return Array.isArray(field.value) ? (field.value as JsonValue[]) : [];
	}

	addArrayItem(field: fieldWithValue) {
		const items = [...this.arrayItems(field)];
		items.push(
			field.itemsSchema
				? this.defaultValueFor(field.itemsSchema)
				: (null as JsonValue),
		);
		field.value = items;
		this.emitSchemaChange();
	}

	removeArrayItem(field: fieldWithValue, index: number) {
		field.value = this.arrayItems(field).filter((_, i) => i !== index);
		this.emitSchemaChange();
	}

	setArrayItem(field: fieldWithValue, index: number, value: JsonValue) {
		const items = [...this.arrayItems(field)];
		items[index] = value;
		field.value = items;
		this.emitSchemaChange();
	}

	/** unique-per-nesting-level control name, so nested forms don't collide */
	controlName(field: fieldWithValue, suffix: string | number = ''): string {
		return `${this.path()}_${field.name}${suffix === '' ? '' : `_${suffix}`}`.replace(
			/[.\s]/g,
			'_',
		);
	}

	private defaultValueFor(schema: OutputSchema, depth = 0): JsonValue {
		if ('enum' in schema && schema.enum?.length) {
			return schema.enum[0] ?? null;
		}
		switch (schema.type) {
			case 'string':
				return '';
			case 'number':
			case 'integer':
				return 0;
			case 'boolean':
				return false;
			case 'array':
				return [];
			case 'object': {
				// seed the same required defaults the nested form displays, so
				// an untouched nested object still serializes to what is shown
				const properties = schema.properties || {};
				const required = schema.required || [];
				if (depth >= 10) return {};
				return required.reduce((acc, key) => {
					const property = properties[key];
					if (property) {
						acc[key] = this.defaultValueFor(property, depth + 1);
					}
					return acc;
				}, {} as JsonObject);
			}
			default:
				return null;
		}
	}

	private fieldsToJSONData(): JsonObject {
		return this.fields().reduce((acc, field) => {
			// `value` already holds the nested object/array built by the child
			// component, so there is nothing to recurse into here
			if (field.value !== undefined) {
				acc[field.name] = field.value;
			}
			return acc;
		}, {} as JsonObject);
	}
}
