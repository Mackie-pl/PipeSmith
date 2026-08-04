import {
	Component,
	ChangeDetectionStrategy,
	computed,
	input,
	model,
} from '@angular/core';
import { ControlContainer, FormsModule, NgForm } from '@angular/forms';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTimePickerModule } from 'ng-zorro-antd/time-picker';
import type { JsonValue } from '@prisma/runtime/library';
import type { OutputSchema } from '@be/types/output-schema';
import { controlKindOf, type ControlKind } from '../control-kind';

export { controlKindOf, type ControlKind };

const pad = (n: number) => String(n).padStart(2, '0');

/** `2024-03-07` (and the leading date of any ISO string). */
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;
/** `14:30` or `14:30:05`. */
const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/;

/**
 * One value editor, picked from the schema node.
 *
 * Split out of the form itself so array items and object properties get exactly
 * the same controls, and so the date/time formats stay in one place: the schema
 * says `"format": "date"`, the user gets a date picker, and the JSON keeps the
 * `YYYY-MM-DD` string the format promises.
 *
 * Clearing a picker or a select emits `undefined` - "no value". `null` is a
 * value in its own right and is set from the form's null toggle, so the two
 * never get confused here.
 */
@Component({
	selector: 'app-value-control',
	templateUrl: './value-control.component.html',
	styleUrl: './value-control.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	viewProviders: [{ provide: ControlContainer, useExisting: NgForm }],
	imports: [
		FormsModule,
		NzInputModule,
		NzInputNumberModule,
		NzSelectModule,
		NzRadioModule,
		NzDatePickerModule,
		NzTimePickerModule,
	],
})
export class ValueControlComponent {
	schema = input.required<OutputSchema>();
	/** Unique within the surrounding `<form>`, so nested forms do not collide. */
	controlName = input.required<string>();
	required = input<boolean>(false);
	value = model<JsonValue | undefined>(undefined);

	kind = computed<ControlKind>(() => controlKindOf(this.schema()));

	options = computed(() => {
		const schema = this.schema();
		return 'enum' in schema ? (schema.enum ?? []) : [];
	});

	placeholder = computed(() => {
		const schema = this.schema();
		if (schema.type !== 'string') return '';
		switch (schema.format) {
			case 'email':
				return 'name@example.com';
			case 'uri':
				return 'https://…';
			case 'uuid':
				return '00000000-0000-0000-0000-000000000000';
			default:
				return '';
		}
	});

	inputType = computed(() => {
		const schema = this.schema();
		if (schema.type !== 'string') return 'text';
		return schema.format === 'email'
			? 'email'
			: schema.format === 'uri'
				? 'url'
				: 'text';
	});

	min = computed(() => {
		const schema = this.schema();
		return 'min' in schema && schema.min !== undefined
			? schema.min
			: -Infinity;
	});

	max = computed(() => {
		const schema = this.schema();
		return 'max' in schema && schema.max !== undefined ? schema.max : Infinity;
	});

	maxLength = computed(() => {
		const schema = this.schema();
		return schema.type === 'string' ? schema.maxLength : undefined;
	});

	/** The current value as a `Date`, or null when there is nothing to show. */
	dateValue = computed<Date | null>(() => {
		const raw = this.value();
		if (typeof raw !== 'string' || !raw) return null;
		switch (this.kind()) {
			case 'date': {
				const match = DATE_RE.exec(raw);
				// Built from the parts rather than parsed: `new Date("2024-03-07")`
				// is UTC midnight, which renders as the day before in the west.
				return match
					? new Date(+match[1], +match[2] - 1, +match[3])
					: null;
			}
			case 'time': {
				const match = TIME_RE.exec(raw);
				if (!match) return null;
				const date = new Date();
				date.setHours(+match[1], +match[2], +(match[3] ?? 0), 0);
				return date;
			}
			case 'datetime': {
				const date = new Date(raw);
				return Number.isNaN(date.getTime()) ? null : date;
			}
			default:
				return null;
		}
	});

	private usesPicker = computed(() =>
		(['date', 'time', 'datetime'] as ControlKind[]).includes(this.kind()),
	);

	/**
	 * A stored value the picker could not read. Shown rather than silently
	 * dropped - the value is still what gets saved until the user picks a new one.
	 */
	unreadable = computed(() => {
		const raw = this.value();
		return this.usesPicker() &&
			typeof raw === 'string' &&
			raw !== '' &&
			this.dateValue() === null
			? raw
			: null;
	});

	/** What the picker was expecting, for the warning above. */
	unreadableLabel = computed(() => {
		const schema = this.schema();
		return schema.type === 'string' && schema.format
			? schema.format
			: schema.type;
	});

	onDatePicked(date: Date | null) {
		if (!date) {
			this.value.set(undefined);
			return;
		}
		switch (this.kind()) {
			case 'date':
				this.value.set(
					`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
				);
				break;
			case 'time':
				this.value.set(
					`${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
				);
				break;
			default:
				this.value.set(date.toISOString());
		}
	}

	/** ng-zorro hands back `null` when a select or picker is cleared. */
	onCleared(next: JsonValue | null) {
		this.value.set(next === null ? undefined : next);
	}
}
