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
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { ControlContainer, NgForm } from '@angular/forms';
import type { JsonObject, JsonValue } from '@prisma/runtime/library';
import type { OutputSchema, OutputSchemaObject } from '@be/types/output-schema';
import { ValueControlComponent } from './value-control/value-control.component';
import {
	controlNameFor,
	defaultValueFor,
	schemaToValueFields,
	valueFieldsToJson,
	type ValueField,
} from './value-fields';

/**
 * The expected-output editor for one example, driven by the scenario's output
 * schema.
 *
 * Laid out like the schema editor it mirrors: one row per field, objects and
 * arrays as cards that can be folded away, and a coloured rail down the left of
 * anything nested so it is obvious what belongs to what. The controls
 * themselves live in {@link ValueControlComponent}.
 */
@Component({
	selector: 'app-output-form',
	templateUrl: './output-form.component.html',
	styleUrl: './output-form.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	viewProviders: [{ provide: ControlContainer, useExisting: NgForm }],
	host: {
		// Lets the stylesheet tint each nesting level differently.
		'[attr.data-depth]': 'depth() % 3',
	},
	imports: [
		NzButtonModule,
		NzIconModule,
		NzToolTipModule,
		ValueControlComponent,
		OutputFormComponent,
	],
})
export class OutputFormComponent {
	outputSchema = input<OutputSchemaObject | null | undefined>(null);
	outputJSON = input<JsonObject | null | undefined>();
	outputJSONChange = output<JsonObject | null>();
	path = input<string>('');
	parentName = input<string>('');
	depth = input<number>(0);

	fields = signal<ValueField[]>([]);

	/**
	 * Folded-away fields, by name. Keyed by name rather than by object identity
	 * because the field list is rebuilt whenever a new value arrives from outside.
	 */
	private collapsedFields = signal<ReadonlySet<string>>(new Set());

	/** Serialized form of the last value we emitted, to ignore our own echo. */
	private lastEmitted: string | null = null;

	/**
	 * Keys of the saved value the schema says nothing about, so they survive a
	 * pass through this form. Examples outlive the schemas that produced them -
	 * dropping a key the user cannot even see here would be silent data loss.
	 */
	private carriedKeys: JsonObject = {};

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
		const { fields, carriedKeys } = schemaToValueFields(
			schema,
			outputJSON,
			this.path(),
		);
		this.carriedKeys = carriedKeys;
		this.fields.set(fields);
	}

	// --- folding ------------------------------------------------------------

	/** Objects and arrays get a card with a body that can be folded away. */
	isBranch(field: ValueField) {
		return field.kind === 'object' || field.kind === 'array';
	}

	isCollapsed(field: ValueField) {
		return this.collapsedFields().has(field.name);
	}

	toggleCollapsed(field: ValueField) {
		this.collapsedFields.update((collapsed) => {
			const next = new Set(collapsed);
			if (!next.delete(field.name)) next.add(field.name);
			return next;
		});
	}

	/** What a folded card says it is hiding. */
	summary(field: ValueField) {
		if (field.kind === 'array') {
			const count = this.arrayItems(field).length;
			return `${count} ${count === 1 ? 'item' : 'items'}`;
		}
		const count = Object.keys(field.objectSchema?.properties ?? {}).length;
		return `${count} ${count === 1 ? 'field' : 'fields'}`;
	}

	// --- null / not set -----------------------------------------------------

	isNull(field: ValueField) {
		return field.value === null;
	}

	/**
	 * Whether to offer the null toggle. Also offered on a field the schema does
	 * not call nullable but whose saved value *is* null - schemas get edited after
	 * examples are written, and without this there would be no way back to a
	 * value.
	 */
	canBeNull(field: ValueField) {
		return field.nullable || field.value === null;
	}

	nullTooltip(field: ValueField) {
		if (!this.isNull(field)) return 'Set this field to null';
		return field.nullable
			? 'Give this field a value again'
			: 'The schema does not mark this field nullable. Give it a value, or mark it nullable in the scenario config.';
	}

	isSet(field: ValueField) {
		return field.value !== undefined;
	}

	/**
	 * `null` and "not set" are different answers: null is a value the output
	 * carries, not-set leaves the key out of the JSON entirely.
	 */
	toggleNull(field: ValueField) {
		if (field.value === null) {
			field.value = field.stash ?? this.defaultValueFor(field.schema);
		} else {
			if (field.value !== undefined) field.stash = field.value;
			field.value = null;
		}
		this.emitSchemaChange();
	}

	clearValue(field: ValueField) {
		if (field.value !== undefined) field.stash = field.value;
		field.value = undefined;
		this.emitSchemaChange();
	}

	onValueChange(field: ValueField, value: JsonValue | undefined) {
		field.value = value;
		this.emitSchemaChange();
	}

	// --- nested values ------------------------------------------------------

	emitSchemaChange() {
		const json = this.fieldsToJSONData();
		this.lastEmitted = JSON.stringify(json);
		this.outputJSONChange.emit(json);
	}

	/** A nested object/array child produced a new value for `field`. */
	onNestedChange(field: ValueField, value: JsonObject | null) {
		field.value = value;
		this.emitSchemaChange();
	}

	asObject(value: JsonValue | undefined): JsonObject | null {
		return value && typeof value === 'object' && !Array.isArray(value)
			? (value as JsonObject)
			: null;
	}

	arrayItems(field: ValueField): JsonValue[] {
		return Array.isArray(field.value) ? (field.value as JsonValue[]) : [];
	}

	addArrayItem(field: ValueField) {
		const items = [...this.arrayItems(field)];
		items.push(
			field.itemsSchema
				? this.defaultValueFor(field.itemsSchema)
				: (null as JsonValue),
		);
		field.value = items;
		this.emitSchemaChange();
	}

	removeArrayItem(field: ValueField, index: number) {
		field.value = this.arrayItems(field).filter((_, i) => i !== index);
		this.emitSchemaChange();
	}

	setArrayItem(
		field: ValueField,
		index: number,
		value: JsonValue | undefined,
	) {
		const items = [...this.arrayItems(field)];
		// An array has no "absent" slot: clearing an item leaves a null behind,
		// and the item's own delete button is how you get rid of it entirely.
		items[index] = value === undefined ? null : value;
		field.value = items;
		this.emitSchemaChange();
	}

	/** Unique-per-nesting-level control name, so nested forms don't collide. */
	controlName(name: string, suffix: string | number = ''): string {
		return controlNameFor(this.path(), name, suffix);
	}

	private defaultValueFor(schema: OutputSchema): JsonValue {
		return defaultValueFor(schema);
	}

	private fieldsToJSONData(): JsonObject {
		return valueFieldsToJson(this.fields(), this.carriedKeys);
	}
}
