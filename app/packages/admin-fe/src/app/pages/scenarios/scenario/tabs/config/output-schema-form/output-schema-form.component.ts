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
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzPopconfirmModule } from 'ng-zorro-antd/popconfirm';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import {
	Field,
	schemaFieldTypes,
} from '@admin/pages/scenarios/output-schema.type';
import {
	blankSchema,
	branchSchema,
	constraintsFor,
	fieldsToSchema,
	schemaToFields,
	type ConstraintDef,
} from './schema-fields';

export type { ConstraintDef, ConstraintKind } from './schema-fields';

@Component({
	selector: 'app-output-schema-form',
	templateUrl: './output-schema-form.component.html',
	styleUrl: './output-schema-form.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		// Lets the stylesheet tint each nesting level differently.
		'[attr.data-depth]': 'depth() % 3',
	},
	imports: [
		NzButtonModule,
		NzFormModule,
		NzSelectModule,
		FormsModule,
		NzInputModule,
		NzCheckboxModule,
		NzIconModule,
		NzInputNumberModule,
		NzPopconfirmModule,
		NzToolTipModule,
		OutputSchemaFormComponent,
	],
})
export class OutputSchemaFormComponent {
	outputSchemaJSON = input<OutputSchemaObject | null>();
	outputSchemaJSONChange = output<OutputSchemaObject | null>();
	path = input<string>('');
	parentName = input<string>('');
	depth = input<number>(0);

	fields = signal<Field[]>([]);

	schemaFieldTypes = schemaFieldTypes;

	/** `-Infinity` is not addressable from a template. */
	readonly unbounded = Number.MIN_SAFE_INTEGER;

	/** Object fields the user has folded away, tracked by `Field` identity. */
	private collapsedFields = signal<ReadonlySet<Field>>(new Set());

	/** Fields whose details panel is open. Purely view state - opening or
	 * closing it never touches the schema. */
	private detailedFields = signal<ReadonlySet<Field>>(new Set());

	/** Keys of the schema we were handed that belong to it rather than a field. */
	private carriedRootKeys: Record<string, unknown> = {};

	/**
	 * The last schema this form emitted. The root binds our output straight back
	 * into our input, so without this we would rebuild `fields` (and every nested
	 * form's inputs) on our own keystrokes.
	 */
	private lastEmitted: OutputSchemaObject | null = null;

	constructor() {
		effect(() => {
			const schema = this.outputSchemaJSON();
			if (schema && schema === this.lastEmitted) return;
			this.schemaToFields(schema);
		});
	}

	/**
	 * The stable schema handed to this field's nested form. Present for objects
	 * and for arrays of objects; `undefined` for leaf fields.
	 */
	branchOf(field: Field): OutputSchemaObject | undefined {
		return field.type === 'array' ? field.itemsSchemaObj : field.schemaObj;
	}

	isCollapsed(field: Field) {
		return this.collapsedFields().has(field);
	}

	toggleCollapsed(field: Field) {
		this.collapsedFields.update((collapsed) => {
			const next = new Set(collapsed);
			if (!next.delete(field)) next.add(field);
			return next;
		});
	}

	childCount(field: Field) {
		const properties =
			field.type === 'array'
				? (field.items as OutputSchemaObject | undefined)?.properties
				: field.properties;
		return Object.keys(properties ?? {}).length;
	}

	itemsType(field: Field) {
		return field.items?.type ?? 'string';
	}

	// --- details panel -----------------------------------------------------

	detailsOpen(field: Field) {
		return this.detailedFields().has(field);
	}

	toggleDetails(field: Field) {
		this.detailedFields.update((open) => {
			const next = new Set(open);
			if (!next.delete(field)) next.add(field);
			return next;
		});
	}

	constraintsFor(field: Field): ConstraintDef[] {
		return constraintsFor(field.type);
	}

	/** How many rules are configured, so a closed panel still advertises them. */
	detailCount(field: Field) {
		const set = this.constraintsFor(field).filter((def) =>
			this.isConstraintSet(field, def.key),
		).length;
		return set + (field.enum ? 1 : 0);
	}

	isConstraintSet(field: Field, key: string) {
		return field.constraints?.[key] !== undefined;
	}

	constraintValue(field: Field, key: string) {
		return field.constraints?.[key];
	}

	setConstraintEnabled(field: Field, def: ConstraintDef, enabled: boolean) {
		field.constraints ??= {};
		if (enabled) field.constraints[def.key] = def.initial;
		else delete field.constraints[def.key];
		this.emitSchemaChange();
	}

	setConstraint(field: Field, key: string, value: unknown) {
		field.constraints ??= {};
		field.constraints[key] = value;
		this.emitSchemaChange();
	}

	/**
	 * Switching "Allowed values" off keeps the list aside rather than dropping
	 * it, so an accidental toggle is recoverable.
	 */
	setEnumEnabled(field: Field, enabled: boolean) {
		if (enabled) {
			field.enum = field.enumStash?.length ? field.enumStash : [''];
		} else {
			field.enumStash = field.enum;
			field.enum = undefined;
		}
		this.emitSchemaChange();
	}

	removeField(field: Field) {
		this.fields.update((fields) => fields.filter((f) => f !== field));
		this.emitSchemaChange();
	}

	schemaToFields(schema: OutputSchemaObject | null | undefined) {
		if (!schema) {
			return;
		}
		const { fields, carriedRootKeys } = schemaToFields(schema);
		this.carriedRootKeys = carriedRootKeys;
		this.fields.set(fields);
		this.collapsedFields.set(new Set());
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

	/** Switching type has to set up (or tear down) that type's nested editor. */
	onTypeChange(field: Field) {
		if (field.type === 'object' && !field.schemaObj) {
			field.properties ??= {};
			field.requiredKeys ??= [];
			field.schemaObj = branchSchema(field.properties, field.requiredKeys);
		}
		if (field.type === 'array' && !field.items) {
			field.items = { type: 'string' };
		}
		if (field.type !== 'array') {
			field.itemsSchemaObj = undefined;
		}
		// `pattern` on a number, `minItems` on a string: keep only what still applies.
		const applicable = new Set(
			this.constraintsFor(field).map((def) => def.key),
		);
		field.constraints = Object.fromEntries(
			Object.entries(field.constraints ?? {}).filter(([key]) =>
				applicable.has(key),
			),
		);
		this.emitSchemaChange();
	}

	onItemsTypeChange(field: Field, type: OutputSchema['type']) {
		field.items = blankSchema(type);
		field.itemsSchemaObj = type === 'object' ? branchSchema({}, []) : undefined;
		this.emitSchemaChange();
	}

	/** Folds a nested form's schema back into the field that owns it. */
	onBranchChange(field: Field, schema: OutputSchemaObject | null) {
		if (field.type === 'array') {
			// Mutated in place so any item-level keys we do not edit survive.
			const items = field.items as OutputSchemaObject;
			items.properties = schema?.properties ?? {};
			if (schema?.required?.length) items.required = schema.required;
			else delete items.required;
		} else {
			field.properties = schema?.properties ?? {};
			field.requiredKeys = schema?.required ?? [];
		}
		this.emitSchemaChange();
	}

	emitSchemaChange() {
		const schema = fieldsToSchema(this.fields(), this.carriedRootKeys);
		this.lastEmitted = schema;
		this.outputSchemaJSONChange.emit(schema);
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
