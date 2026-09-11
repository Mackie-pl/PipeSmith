#!/usr/bin/env bun
/**
 * Ground truth for example 5 — "Kalendarz wydarzeń na Plaży Miejskiej w Luboniu
 * w czerwcu i lipcu 2026".
 *
 * The poster is a weekday grid, so it is encoded as a weekday pattern plus
 * explicit exceptions rather than transcribed cell by cell. Same reasoning as
 * build-labels.ts: 70+ events typed out by hand would carry transcription
 * errors into the labels everything else is scored against.
 *
 * The four themed Saturdays are single events with `sub_slots`, not three
 * separate events - which is the distinction this poster exists to test.
 *
 * The grid is still generated day by day and only then run through
 * `compressSeries`, which collapses a group into `repeat` ONLY when the rhythm
 * reproduces its dates exactly. Writing the rhythms by hand would be faster and
 * would eventually promise a date the poster does not print - the every-other-
 * Wednesday sensory classes are the case in point, and they stay expanded.
 */

import { canonicalSortEvents, type Extraction, type ModelEvent } from "../src/schema";
import { compressSeries } from "../src/series";

const VENUE = "Plaża Miejska w Luboniu";
const TOWN = "Luboń";
const CONTAINER = "Kalendarz wydarzeń na Plaży Miejskiej w Luboniu w czerwcu i lipcu 2026";
const NO_PRICE = { free: null, amount_pln: null, note: null };

interface Slot {
	time: string;
	title: string;
	tags: string[];
	ageMin?: number | null;
	ageMax?: number | null;
	ageLabel?: string | null;
	kids?: boolean;
}

const KIDS_ANIMATION = (time: string): Slot => ({
	time,
	title: "Animacje dla dzieci",
	tags: ["dzieci:animacje"],
	kids: true,
});

/** Weekday -> the slots that repeat every week. 0 = Sunday. */
const WEEKLY: Record<number, Slot[]> = {
	1: [KIDS_ANIMATION("18:00")],
	2: [KIDS_ANIMATION("18:00"), { time: "19:00", title: "Tabata", tags: ["sport:tabata"] }],
	3: [
		KIDS_ANIMATION("18:00"),
		{ time: "18:30", title: "Tańce dla dzieci", tags: ["dzieci:taniec"], kids: true },
	],
	4: [
		KIDS_ANIMATION("18:00"),
		{ time: "18:30", title: "Salsa & Bachata", tags: ["muzyka:taniec"] },
	],
	5: [
		{ time: "17:00", title: "Joga dla dzieci", tags: ["dzieci:joga", "sport:joga"], kids: true },
		KIDS_ANIMATION("18:00"),
		{ time: "19:00", title: "Taniec użytkowy", tags: ["muzyka:taniec"] },
	],
	0: [
		KIDS_ANIMATION("12:00"),
		{
			time: "15:30",
			title: "Zajęcia kreatywne dla dzieci",
			tags: ["dzieci:kreatywne", "warsztaty:kreatywne"],
			kids: true,
		},
		KIDS_ANIMATION("18:00"),
	],
};

/** Slots printed on one specific date on top of the weekly pattern. */
const EXTRA: Record<string, Slot[]> = {
	"2026-07-01": [sensory()],
	"2026-07-15": [sensory()],
	"2026-07-29": [sensory()],
	"2026-07-16": [{ time: "21:45", title: "Kino na leżaku", tags: ["film:plener", "film:kino"] }],
};

function sensory(): Slot {
	return {
		time: "16:30",
		title: "Zajęcia sensoryczne dla dzieci w wieku 1-4",
		tags: ["dzieci:sensoryczne"],
		ageMin: 1,
		ageMax: 4,
		ageLabel: "dla dzieci w wieku 1-4",
		kids: true,
	};
}

/** The themed Saturdays: one event, three sub-slots. */
const THEMED: Record<string, { title: string }> = {
	"2026-07-04": { title: "Cio przygodo! – wydarzenie w stylu włoskim" },
	"2026-07-11": { title: "Bonjour, przygodo! – wydarzenie w stylu francuskim" },
	"2026-07-18": { title: "Słoneczna Hiszpania – wydarzenie w stylu hiszpańskim" },
	"2026-07-25": { title: "Kolorowa fiesta – wydarzenie w stylu latynoamerykańskim" },
};

const THEMED_SLOTS = [
	{ time: "09:00", label: "Joga", age: null },
	{ time: "12:00", label: "Animacje dla dzieci", age: null },
	{ time: "18:00", label: "Animacje dla dzieci", age: null },
];

const base = (title: string, date: string): ModelEvent => ({
	title,
	date_start: date,
	date_end: null,
	// Every event is emitted one-off here; compressSeries is what sets a rhythm.
	repeat: "",
	time_start: null,
	time_end: null,
	venue: VENUE,
	town: TOWN,
	price: NO_PRICE,
	age: null,
	// A string, not a boolean: the scenario schema spells this field as the
	// enum "true" | "false" | "maybe", because it has one `type` per field and
	// cannot express upstream's `boolean | "maybe"` union. Same reason as
	// build-labels.ts; `score.ts` compares these as strings either way.
	family_friendly: "true",
	tags: [],
	registration: "",
	sub_slots: null,
	conditional: "",
	container: CONTAINER,
	source_url: "",
	is_noise: false,
});

const fromSlot = (slot: Slot, date: string): ModelEvent => ({
	...base(slot.title, date),
	time_start: slot.time,
	tags: slot.tags,
	age:
		slot.ageMin === undefined
			? null
			: { min: slot.ageMin ?? null, max: slot.ageMax ?? null, label: slot.ageLabel ?? null },
	family_friendly: slot.kids ? "true" : "maybe",
});

const iso = (date: Date) => date.toISOString().slice(0, 10);

const events: ModelEvent[] = [];

// Season opening runs across the weekend of 27-28 June, printed in both cells.
for (const date of ["2026-06-27", "2026-06-28"]) {
	events.push({
		...base("Otwarcie sezonu na Plaży Miejskiej w Luboniu", date),
		tags: ["plaża", "otwarcie sezonu"],
	});
}

for (
	let cursor = new Date("2026-06-29T00:00:00Z");
	cursor <= new Date("2026-07-31T00:00:00Z");
	cursor.setUTCDate(cursor.getUTCDate() + 1)
) {
	const date = iso(cursor);
	const themed = THEMED[date];
	if (themed) {
		events.push({
			...base(themed.title, date),
			time_start: "09:00",
			tags: ["dzieci:animacje", "sport:joga", "wydarzenie tematyczne"],
			sub_slots: THEMED_SLOTS,
		});
		continue;
	}
	const slots = [...(EXTRA[date] ?? []), ...(WEEKLY[cursor.getUTCDay()] ?? [])];
	for (const slot of slots) events.push(fromSlot(slot, date));
}

// Compression pulls one-offs out of their date order; sorting here is the same
// ordering `setLabel` applies on upload, so the file matches what is stored.
const series = canonicalSortEvents(compressSeries(events));
const extraction: Extraction = { events: series, followups: [] };

await Bun.write(
	new URL("./5.json", import.meta.url),
	`${JSON.stringify(extraction, null, 2)}\n`,
);
console.log(
	`example 5: ${events.length} occurrences -> ${series.length} events ` +
		`(${series.filter((e) => e.repeat).length} with a rhythm) -> 5.json`,
);
