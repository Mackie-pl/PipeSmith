#!/usr/bin/env bun
/**
 * Ground-truth builders for the poster set.
 *
 * Written as a generator rather than hand-typed JSON: the calendar posters
 * repeat the same venue/town/registration across dozens of events, and typing
 * those out by hand is how transcription errors get baked into the labels the
 * whole eval is measured against.
 *
 * Emits one <exampleId>.json per poster into this directory.
 *
 *   bun eval/poster-eval/labels/build-labels.ts
 */

import { canonicalSortEvents, type Extraction, type ModelEvent } from "../src/schema";
import { compressSeries } from "../src/series";

type Age = { min: number | null; max: number | null; label: string | null };

const age = (min: number | null, max: number | null, label: string | null = null): Age => ({
	min,
	max,
	label,
});

const noPrice = { free: null, amount_pln: null, note: null };

/** The values `scenario-output-schema.json` allows for `family_friendly`. */
type FamilyFriendly = "true" | "false" | "maybe";

interface EventInput {
	title: string;
	date_start: string;
	date_end?: string | null;
	time_start?: string | null;
	time_end?: string | null;
	venue?: string;
	town: string;
	price?: { free: boolean | null; amount_pln: number | null; note: string | null };
	age?: Age | null;
	/**
	 * Written as a string, not a boolean.
	 *
	 * Upstream models this as `boolean | "maybe"`, which the scenario schema
	 * cannot express - it has one `type` per field and no unions - so
	 * `scenario-output-schema.json` spells it as the three-way string enum, and
	 * the labels have to match or every one of them is flagged in the example
	 * editor. Scoring is unaffected: `score.ts` already compares these with
	 * `String(a) === String(b)`.
	 */
	family_friendly?: FamilyFriendly;
	tags?: string[];
	registration?: string;
	sub_slots?: unknown[] | null;
	conditional?: string;
	container?: string;
}

/** Fill every key the schema requires, so labels never differ from model output
 *  merely by which optional keys were omitted. */
const event = (input: EventInput): ModelEvent => ({
	title: input.title,
	date_start: input.date_start,
	date_end: input.date_end ?? null,
	// Always one-off here: rhythms are derived by compressSeries from the dates
	// that were actually transcribed, never asserted by hand. A hand-written
	// "wt" is a claim about dates nobody re-checked.
	repeat: "",
	time_start: input.time_start ?? null,
	time_end: input.time_end ?? null,
	venue: input.venue ?? "",
	town: input.town,
	price: input.price ?? noPrice,
	age: input.age ?? null,
	family_friendly: input.family_friendly ?? "true",
	tags: input.tags ?? [],
	registration: input.registration ?? "",
	sub_slots: input.sub_slots ?? null,
	conditional: input.conditional ?? "",
	container: input.container ?? "",
	source_url: "",
	is_noise: false,
});

// --- poster 6: Letnie półkolonie z Ośrodkiem Kultury (Luboń) ---------------

const LUBON = {
	venue: "Ośrodek Kultury w Luboniu",
	town: "Luboń",
	registration:
		"Zapisy osobiste od czwartku 11 czerwca 2026 r. od godz. 17.00; www.oklubon.pl",
	container: "Letnie półkolonie z Ośrodkiem Kultury",
	price: { free: false, amount_pln: 440, note: "za tygodniowy turnus za dziecko" },
	age: age(7, 11, "od 7 do 11 lat"),
	tags: ["dzieci:półkolonie", "warsztaty:plecionkarstwo", "warsztaty:kulinarne"],
};

const polkolonie: Extraction = {
	events: [
		event({
			...LUBON,
			title: "Letnie półkolonie z Ośrodkiem Kultury — turnus 1",
			date_start: "2026-07-13",
			date_end: "2026-07-17",
		}),
		event({
			...LUBON,
			title: "Letnie półkolonie z Ośrodkiem Kultury — turnus 2",
			date_start: "2026-07-20",
			date_end: "2026-07-24",
		}),
	],
	followups: [],
};

// --- poster 8: Lato z Biblioteką (Mosina) ----------------------------------

const BIBLIO = {
	town: "Mosina",
	registration: "Rezerwacja miejsc: 61 8 132 332, 509 811 085",
	container: "Lato z Biblioteką",
	price: noPrice,
};
const LIBRARY_VENUE = "Mosińska Biblioteka Publiczna, ul. Dworcowa 4, 62-050 Mosina";
const PARK_VENUE = "Ptasi Park, Mosina";

/**
 * A recurring activity on the calendar: [time, title, ageMin, ageMax, ageLabel,
 * inPark, tags]. Each appears on many dates, so it is defined once and reused -
 * the calendar's whole structure is a handful of activities on a date grid.
 */
type EventRow = [string, string, number, number, string, boolean, string[]];

const MOLIKI: EventRow = [
	"10:00",
	"Moliki. Zajęcia literackie (Ptasi Park)",
	2,
	5,
	"2-5 lat",
	true,
	["dzieci:zajęcia literackie", "książki"],
];
const LAMIGLOWKI: EventRow = [
	"12:00",
	"Biblioteczne łamigłówki",
	6,
	8,
	"6-8 lat",
	false,
	["dzieci:łamigłówki", "książki"],
];
const NELA: EventRow = [
	"12:00",
	"Nela na tropie przygód",
	7,
	8,
	"7-8 lat",
	false,
	["dzieci:spotkanie", "książki"],
];
const PLANSZOWKI: EventRow = [
	"12:00",
	"Planszówki w bibliotece",
	6,
	9,
	"6-9 lat",
	false,
	["dzieci:gry planszowe"],
];
const TWORCZE: EventRow = [
	"12:00",
	"Twórcze spotkania z książką – zajęcia plastyczne",
	7,
	8,
	"7-8 lat",
	false,
	["warsztaty:plastyczne", "książki"],
];
const SENSORYCZNE: EventRow = [
	"17:00",
	"Zajęcia sensoryczne – kulamy kule",
	4,
	6,
	"4-6 lat",
	false,
	["dzieci:sensoryczne"],
];
const HISZPANIA: EventRow = [
	"11:00",
	"Hiszpania pod palmami",
	6,
	10,
	"6-10 lat",
	false,
	["dzieci:zajęcia", "podróże"],
];
const KAMISHIBAI: EventRow = [
	"12:00",
	"Kamishibai",
	4,
	6,
	"4-6 lat",
	false,
	["dzieci:teatr", "książki"],
];
const SPEKTAKL: EventRow = [
	"10:00",
	'Spektakl „Klaudynek i Klaudynka" (Teatr Dzieci Miłość)',
	6,
	9,
	"6-9 lat",
	false,
	["dzieci:teatr", "spektakl"],
];

const JULY: [number, EventRow][] = [
	[1, SPEKTAKL],
	[3, LAMIGLOWKI],
	[7, MOLIKI],
	[8, PLANSZOWKI],
	[9, TWORCZE],
	[14, MOLIKI],
	[15, NELA],
	[16, KAMISHIBAI],
	[21, MOLIKI],
	[22, TWORCZE],
	[23, HISZPANIA],
	[28, MOLIKI],
	[29, SENSORYCZNE],
	[30, HISZPANIA],
];

const AUGUST: [number, EventRow][] = [
	[4, MOLIKI],
	[5, LAMIGLOWKI],
	[6, NELA],
	[11, MOLIKI],
	[12, TWORCZE],
	[13, SENSORYCZNE],
	[18, MOLIKI],
	[19, TWORCZE],
	[25, MOLIKI],
	[26, PLANSZOWKI],
	[27, PLANSZOWKI],
];

const pad = (n: number) => String(n).padStart(2, "0");

const fromRow = (month: number, day: number, row: EventRow): ModelEvent => {
	const [time, title, minAge, maxAge, label, inPark, tags] = row;
	return event({
		...BIBLIO,
		title,
		date_start: `2026-${pad(month)}-${pad(day)}`,
		time_start: time,
		venue: inPark ? PARK_VENUE : LIBRARY_VENUE,
		age: age(minAge, maxAge, label),
		tags,
	});
};

/**
 * Transcribed cell by cell, then compressed - never the other way round.
 *
 * One group here turns out to be an exact rhythm - the Tuesday "Moliki" runs
 * 7 July - 25 August without a gap - while "Twórcze spotkania" lands on a
 * Thursday once and Wednesdays after, and "Hiszpania pod palmami" has only two
 * dates. Both stay written out. That verdict comes from the dates, which is the
 * only place it can honestly come from.
 */
const latoZBiblioteka: Extraction = {
	// Sorted after compression, which pulls the collapsed row out of date order —
	// the same ordering `setLabel` applies on upload.
	events: canonicalSortEvents(
		compressSeries([
			...JULY.map(([day, row]) => fromRow(7, day, row)),
			...AUGUST.map(([day, row]) => fromRow(8, day, row)),
		]),
	),
	followups: [],
};

// --- emit ------------------------------------------------------------------

const OUTPUT: Record<number, Extraction> = {
	6: polkolonie,
	8: latoZBiblioteka,
};

for (const [exampleId, extraction] of Object.entries(OUTPUT)) {
	const path = new URL(`./${exampleId}.json`, import.meta.url);
	await Bun.write(path, `${JSON.stringify(extraction, null, 2)}\n`);
	const series = extraction.events?.filter((e) => e.repeat).length ?? 0;
	console.log(
		`example ${exampleId}: ${extraction.events?.length} events ` +
			`(${series} with a rhythm) -> ${exampleId}.json`,
	);
}
