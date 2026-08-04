/**
 * A real scenario schema, kept as the fixture the schema plumbing is tested
 * against: an events extractor written in TypeBox, with the shapes that used to
 * break it - `X | null` unions, `Type.Integer()`, `format: "date"`, notes
 * attached to the union rather than the branch, nested objects and arrays of
 * objects, and `additionalProperties: false` at every level.
 *
 * TypeBox emits standard JSON Schema, which is *not* our dialect. That is the
 * point of the fixture: everything downstream has to cope with a schema in this
 * form, whether it is converted on the way in or read as stored.
 */

import { Type, FormatRegistry, type TSchema } from "@sinclair/typebox";

/** YYYY-MM-DD - kontrakt events.json; wszystko inne to dla nas brak daty. */
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

FormatRegistry.Set("date", (value) => ISO_DATE.test(value));

/** "T albo null". Uwaga idzie na unie, nie na galaz - renderer czyta description z pola. */
const orNull = <T extends TSchema>(schema: T, note?: string) =>
	Type.Union(
		[schema, Type.Null()],
		note === undefined ? {} : { description: note },
	);

const HHMM = { "x-render": '"HH:MM"' };
const ISO_DAY = { format: "date", "x-render": '"YYYY-MM-DD"' };

const orEmpty = (note: string) =>
	Type.String({ default: "", description: `${note}; "" gdy brak` });

export const closed = <T extends Record<string, TSchema>>(props: T) =>
	Type.Object(props, { additionalProperties: false });

const AGE_NOTE = '"4+"->min:4; "roczniki 2015-2016"->przelicz na wiek';
const TAGS_NOTE = 'zagniezdzone, np. "dzieci:dmuchance", "muzyka:koncert"';
const DATE_NOTE = "wywnioskuj rok z kontekstu; pomin wydarzenia zakonczone";
const NOISE_NOTE = "komisje rady, przetargi, ogloszenia urzedowe -> true";
const SLOTS_NOTE = "etapy wydarzenia (np. 12-18 dzieci, 18-22 dorosli)";
const CONTAINER_NOTE = 'nazwa wydarzenia-kontenera; "" gdy samodzielne';
const REASON_NOTE = '"program PDF" | "szczegoly wydarzenia" | "plakat"';

export const AgeSchema = closed({
	min: orNull(Type.Integer()),
	max: orNull(Type.Integer()),
	label: orNull(Type.String(), 'oryginalny zapis, np. "4+"'),
});

export const PriceSchema = closed({
	free: orNull(Type.Boolean()),
	amount_pln: orNull(Type.Number()),
	note: orNull(Type.String()),
});

export const SubSlotSchema = closed({
	time: Type.String(HHMM),
	label: Type.String(),
	age: orNull(AgeSchema),
});

export const EventSchema = closed({
	title: Type.String(),
	date_start: Type.String({ ...ISO_DAY, description: DATE_NOTE }),
	date_end: orNull(Type.String(ISO_DAY)),
	time_start: orNull(Type.String(HHMM)),
	time_end: orNull(Type.String(HHMM)),
	venue: orEmpty("pelna nazwa miejsca + adres jesli podany"),
	town: orEmpty("miejscowosc"),
	price: PriceSchema,
	age: orNull(AgeSchema, AGE_NOTE),
	family_friendly: Type.Union([Type.Boolean(), Type.Literal("maybe")], {
		default: "maybe",
	}),
	tags: Type.Array(Type.String(), { description: TAGS_NOTE }),
	registration: orEmpty("telefon/link do zapisow jesli jest"),
	sub_slots: orNull(Type.Array(SubSlotSchema), SLOTS_NOTE),
	conditional: orEmpty('np. "przy deszczu przeniesione na 26.07"'),
	container: Type.String({ default: "", description: CONTAINER_NOTE }),
	source_url: Type.String({ default: "" }),
	is_noise: Type.Boolean({ description: NOISE_NOTE, default: false }),
});

export const FollowupSchema = closed({
	url: Type.String(),
	reason: Type.String({ description: REASON_NOTE }),
});

/** Calosc odpowiedzi modelu - to ten schemat idzie do `response_format`. */
export const ExtractionSchema = closed({
	events: Type.Array(EventSchema),
	followups: Type.Array(FollowupSchema),
});

/** The schema as it arrives from outside: plain JSON, no TypeBox symbols. */
export const extractionJsonSchema = (): Record<string, unknown> =>
	JSON.parse(JSON.stringify(ExtractionSchema));

/** An expected output an author would write for this scenario. */
export const validExtraction = () => ({
	events: [
		{
			title: "Piknik rodzinny na powitanie lata",
			date_start: "2026-08-15",
			date_end: null,
			time_start: "12:00",
			time_end: "18:00",
			venue: "Park Miejski, ul. Kwiatowa 1",
			town: "Brzeg",
			price: { free: true, amount_pln: null, note: null },
			// `max: null` is the case that used to be reported as
			// "Incorrect type. Expected string".
			age: { min: 4, max: null, label: "4+" },
			family_friendly: true,
			tags: ["dzieci:dmuchance", "muzyka:koncert"],
			registration: "",
			sub_slots: [
				{
					time: "12:00",
					label: "blok dla dzieci",
					age: { min: 4, max: 12, label: "4-12" },
				},
				{ time: "18:00", label: "koncert", age: null },
			],
			conditional: 'przy deszczu przeniesione na 26.07',
			container: "Lato w miescie",
			source_url: "https://example.org/piknik",
			is_noise: false,
		},
		{
			title: "Sesja rady miejskiej",
			date_start: "2026-08-20",
			date_end: null,
			time_start: null,
			time_end: null,
			venue: "",
			town: "Brzeg",
			price: { free: null, amount_pln: null, note: null },
			// the whole object is nullable, not just its fields
			age: null,
			family_friendly: false,
			tags: [],
			registration: "",
			sub_slots: null,
			conditional: "",
			container: "",
			source_url: "",
			is_noise: true,
		},
	],
	followups: [
		{ url: "https://example.org/program.pdf", reason: "program PDF" },
	],
});
