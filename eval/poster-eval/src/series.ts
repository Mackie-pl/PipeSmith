/**
 * Recurrence rhythm - the `repeat` field, expanded and compressed.
 *
 * Mirrors upstream `shared/series.ts` + `expandRepeat` from `pipeline/series.ts`
 * (the scraper project), for the same reason `schema.ts` mirrors the contract:
 * that code lives in another repo and this tool must run without it checked out.
 * Keep the two readable side by side when the upstream rhythm grammar changes.
 *
 * Why the eval needs it at all: `repeat` is *wire compression only*. Upstream
 * runs `expandRepeat()` immediately after extraction, so nothing downstream ever
 * sees the field - one weekly activity printed on a calendar poster is the same
 * data whether the model emits 29 dated events or one event with
 * `repeat: "pn,wt,sr,cz,pt,nd"`. Scoring must therefore compare the *expanded*
 * form on both sides, or the eval would grade an encoding choice as accuracy and
 * two models with identical extractions could score 100% and 0%.
 *
 * Two deliberate deviations from upstream:
 *
 *  - **No clipping to "today".** `expandRepeat()` upstream drops occurrences
 *    before the run date, because a season poster arrives mid-season. Here both
 *    sides of the comparison are already filtered by the pinned reference date
 *    via the prompt, and clipping again would silently delete dates the label
 *    and the model agree on.
 *  - **`repeat` is cleared on the expanded records.** Upstream keeps it (it is
 *    dead weight there, and `foldSeries` treats it as volatile). Here a label
 *    expanded from a rhythm has to come out byte-identical to a model that
 *    listed the dates one by one, so the field goes back to "".
 */

/** Expansion ceiling, as upstream: a `codziennie` with a date_end a year out
 *  would otherwise turn one line into three hundred records. */
export const MAX_OCCURRENCES = 60;

/**
 * Occurrences a group needs before `compressSeries` will write it as a rhythm.
 *
 * Only two dates is not yet a rhythm you can see on a poster - and for two
 * consecutive days it is actively misleading, since a weekend event printed in
 * both cells is a date range, not a recurrence. Expansion has no such floor
 * (upstream expands from two), so this is purely about what ground truth *says*,
 * not about what a model is allowed to answer.
 */
export const MIN_SERIES = 3;

export type Repeat = { kind: "daily" } | { kind: "weekdays"; days: number[] };

/** Diacritics go first: models and sources drop them interchangeably
 *  ("sroda", "śr", "Śr"). */
const deascii = (value: string): string =>
	value
		.toLowerCase()
		.replace(/ą/g, "a")
		.replace(/ć/g, "c")
		.replace(/ę/g, "e")
		.replace(/ł/g, "l")
		.replace(/ń/g, "n")
		.replace(/ó/g, "o")
		.replace(/ś/g, "s")
		.replace(/[źż]/g, "z");

/** Matched by PREFIX, not equality: the prompt asks for "pn,wt,sr" but a chatty
 *  model writes "pon, wt, sroda". The prefixes are disjoint. */
const DAY_PATTERNS: readonly (readonly [RegExp, number])[] = [
	[/^(nd|ndz|niedz)/, 0],
	[/^(pn|pon)/, 1],
	[/^wt/, 2],
	[/^(sr|srod)/, 3],
	[/^cz/, 4],
	[/^(pt|pia)/, 5],
	[/^(sb|sob)/, 6],
];

/** Canonical token per JS weekday index, i.e. the notation the prompt asks for. */
const DAY_TOKENS = ["nd", "pn", "wt", "sr", "cz", "pt", "sb"] as const;

/** Polish weeks start on Monday; JS weekday indices start on Sunday. Without
 *  this, "sb,nd" would be written "nd,sb" and read as a different-looking rule. */
const weekOrder = (day: number): number => (day + 6) % 7;

/**
 * The rhythm, or null when it cannot be read.
 *
 * One unreadable member invalidates the WHOLE rule, as upstream: reading
 * "sb, niedziele parzyste" as plain Saturdays would quietly invent half the
 * occurrences. A rule that cannot be read leaves the event one-off - visibly
 * incomplete beats invisibly false.
 */
export function parseRepeat(raw: string | null | undefined): Repeat | null {
	const value = deascii(String(raw ?? "")).trim();
	if (!value) return null;
	if (value.startsWith("codzienn")) return { kind: "daily" };
	const days = new Set<number>();
	for (const part of value.split(/[,;/\s]+/).filter(Boolean)) {
		const hit = DAY_PATTERNS.find(([pattern]) => pattern.test(part));
		if (!hit) return null;
		days.add(hit[1]);
	}
	return days.size ? { kind: "weekdays", days: [...days].sort((a, b) => a - b) } : null;
}

/** "pn,sr,pt" for a parsed rule - the inverse of `parseRepeat`, in week order. */
export const formatRepeat = (rule: Repeat): string =>
	rule.kind === "daily"
		? "codziennie"
		: [...rule.days]
				.sort((a, b) => weekOrder(a) - weekOrder(b))
				.map((day) => DAY_TOKENS[day])
				.join(",");

// --- date arithmetic on ISO strings ---------------------------------------
// Strings, not Date objects: every value here is a YYYY-MM-DD from the wire, and
// round-tripping through local time is how an off-by-one day gets in.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDate = (value: unknown): value is string =>
	typeof value === "string" && ISO_DATE.test(value);

export const dayOfWeek = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

export const addDays = (iso: string, days: number): string => {
	const date = new Date(`${iso}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() + days);
	return date.toISOString().slice(0, 10);
};

/** Occurrences of `rule` in [from, to], inclusive. */
export function occurrences(
	rule: Repeat,
	from: string,
	to: string,
	cap = MAX_OCCURRENCES,
): string[] {
	const out: string[] = [];
	for (let day = from; day <= to && out.length < cap; day = addDays(day, 1)) {
		if (rule.kind === "daily" || rule.days.includes(dayOfWeek(day))) out.push(day);
	}
	return out;
}

// --- expansion -------------------------------------------------------------

interface RepeatableEvent {
	date_start?: string | null;
	date_end?: string | null;
	repeat?: string | null;
	[key: string]: unknown;
}

/**
 * Dates a rhythm expands to, or [] when anything is missing - each guard ends
 * the same way upstream's does, by leaving the event one-off.
 *
 * `date_end` is required by the prompt precisely because there is nothing
 * honest to substitute for it: an invented end date invents occurrences.
 */
function plannedDates(event: RepeatableEvent): string[] {
	const rule = parseRepeat(event.repeat);
	if (!rule) return [];
	const start = event.date_start;
	const end = event.date_end;
	if (!isIsoDate(start) || !isIsoDate(end) || end <= start) return [];
	return occurrences(rule, start, end);
}

/**
 * Expand every `repeat` into single-day events, so two extractions of the same
 * poster are comparable regardless of which representation each model chose.
 *
 * Events without a usable rhythm pass through untouched - including the ones
 * where the model set `repeat` but forgot `date_end`. That is not leniency: it
 * is exactly what production does with such a record, and the resulting event
 * shortfall is what `eventCountError` should be charging for.
 */
export function expandRepeat<T extends RepeatableEvent>(events: T[]): T[] {
	const out: T[] = [];
	for (const event of events) {
		if (!event.repeat) {
			out.push(event);
			continue;
		}
		const dates = plannedDates(event);
		if (dates.length < 2) {
			out.push(event);
			continue;
		}
		for (const date of dates) {
			out.push({ ...event, date_start: date, date_end: null, repeat: "" });
		}
	}
	return out;
}

// --- compression -----------------------------------------------------------

/**
 * Fields allowed to differ inside one series. Mirrors upstream's `VOLATILE`
 * minus `source_url`: there, a calendar gives every occurrence its own URL; a
 * poster has exactly one provenance, so letting it vary here could only hide a
 * real difference.
 */
const VOLATILE = new Set(["date_start", "date_end", "repeat"]);

const identity = (event: RepeatableEvent): string =>
	JSON.stringify(
		Object.entries(event)
			.filter(([key]) => !VOLATILE.has(key))
			.sort(([a], [b]) => a.localeCompare(b)),
	);

/**
 * The inverse of `expandRepeat`: collapse events that differ only by date into
 * one record carrying a rhythm. `expandRepeat(compressSeries(x))` is `x`.
 *
 * Lossless BY CONSTRUCTION, which is the whole point of doing this in code
 * rather than by hand in the ground truth. A group collapses only when its
 * dates are *exactly* what the rule generates across [first, last] - so the
 * beach calendar's every-other-Wednesday sensory classes (1, 15, 29 July) stay
 * three separate events, because "sr" would silently promise the 8th and 22nd.
 * Hand-compressed labels are where that kind of lie gets in unnoticed.
 *
 * Only single-day events participate: a `date_end` means "runs continuously"
 * (a three-day festival), and merging that meaning with "recurs" would turn one
 * festival into three afternoons.
 *
 * See `MIN_SERIES` for why a two-date group is left alone.
 */
export function compressSeries<T extends RepeatableEvent>(events: T[]): T[] {
	const groups = new Map<string, T[]>();
	const untouched: T[] = [];
	for (const event of events) {
		if (event.date_end || event.repeat || !isIsoDate(event.date_start)) {
			untouched.push(event);
			continue;
		}
		const key = identity(event);
		const group = groups.get(key);
		if (group) group.push(event);
		else groups.set(key, [event]);
	}

	const out: T[] = [...untouched];
	for (const group of groups.values()) {
		const dates = [...new Set(group.map((event) => String(event.date_start)))].sort();
		const rule = dates.length < MIN_SERIES ? null : ruleFor(dates);
		if (!rule) {
			out.push(...group);
			continue;
		}
		out.push({
			...group[0]!,
			date_start: dates[0]!,
			date_end: dates[dates.length - 1]!,
			repeat: formatRepeat(rule),
		});
	}
	return out;
}

/** The rhythm whose occurrences over [first, last] are exactly `dates`, or null
 *  when no rule reproduces the list without adding or dropping a date. */
function ruleFor(dates: string[]): Repeat | null {
	const first = dates[0]!;
	const last = dates[dates.length - 1]!;
	const fits = (rule: Repeat) =>
		occurrences(rule, first, last, dates.length + 1).join() === dates.join();
	const daily: Repeat = { kind: "daily" };
	if (fits(daily)) return daily;
	const weekdays: Repeat = {
		kind: "weekdays",
		days: [...new Set(dates.map(dayOfWeek))].sort((a, b) => a - b),
	};
	return fits(weekdays) ? weekdays : null;
}
