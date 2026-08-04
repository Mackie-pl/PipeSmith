#!/usr/bin/env bun
/**
 * Wrap the single-event schema in the `{events, followups}` envelope the
 * examples actually carry.
 *
 * The scenario's `expectedOutputSchema` described ONE event, while every
 * example's `expectedOutput` is `{events: Event[], followups: Followup[]}` -
 * matching upstream's `ExtractionSchema`, because one poster can advertise many
 * events. That mismatch is not cosmetic: the example editor generates its
 * expected-output form from this schema, so a single-event schema renders the
 * wrong fields for data that is actually an envelope.
 *
 * Note this needs no `anyOf`: arrays and nested objects are both inside
 * OutputSchema's vocabulary. Only the *union* constructs were ever the problem,
 * and the flat event definition never used them.
 *
 * Input:  scenario-output-schema.json  (the single-event shape, verbatim)
 * Output: scenario-output-schema.wrapped.json  (what actually gets installed)
 *
 *   bun eval/poster-eval/labels/build-scenario-schema.ts
 */

const here = (name: string) => new URL(`./${name}`, import.meta.url);

const eventSchema = await Bun.file(here("scenario-output-schema.json")).json();

/** Mirrors upstream's FollowupSchema; `reason` is a closed set in practice, but
 *  kept as a described string to match how the event fields are written. */
const followupSchema = {
	type: "object",
	required: ["url", "reason"],
	properties: {
		url: { type: "string" },
		reason: {
			type: "string",
			description: '"program PDF" | "szczegóły wydarzenia" | "plakat"',
		},
	},
};

const wrapped = {
	type: "object",
	required: ["events", "followups"],
	properties: {
		events: {
			type: "array",
			items: eventSchema,
			description:
				"Jeden plakat może zawierać wiele wydarzeń (np. kalendarz imprez) — wypisz każde osobno. " +
				"Posortuj rosnąco wg date_start, potem time_start, potem title.",
		},
		followups: {
			type: "array",
			items: followupSchema,
			description: "Linki do doprecyzowania (program PDF, strona wydarzenia)",
		},
	},
};

await Bun.write(
	here("scenario-output-schema.wrapped.json"),
	`${JSON.stringify(wrapped, null, 2)}\n`,
);

console.log(
	`wrapped ${eventSchema.required?.length ?? 0} event fields into {events, followups} ` +
		"-> scenario-output-schema.wrapped.json",
);
