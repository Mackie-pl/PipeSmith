/**
 * The three places a scenario's output schema is read have to agree:
 *
 *   1. the config tab, where the schema itself is edited and linted against the
 *      meta-schema,
 *   2. the example tab, where an expected *value* is linted against that schema,
 *   3. the provider, which is asked to produce a value matching it.
 *
 * They agreed on nothing for a schema written as plain JSON Schema - TypeBox
 * output being the ordinary way to get one. A node the dialect had no `type` for
 * was read as a string, so `"max": null` under an `integer | null` union was
 * reported in the example editor as `Incorrect type. Expected "string"`.
 *
 * These tests pin the conversions in both directions, using a real scenario
 * schema (see ./events-schema.fixture) as the fixture. `ajv` stands in for the
 * editor's linter: Monaco validates JSON Schema, and what matters here is which
 * values a schema admits, not which library says so.
 */

import { describe, expect, test } from "bun:test";
import Ajv from "ajv";
import { Value } from "@sinclair/typebox/value";
import {
	OutputSchema,
	asOutputSchema,
	explainOutputSchemaProblems,
	toJsonSchema,
} from "./output-schema";
import {
	isOutputSchemaNode,
	sanitizeToOutputSchema,
} from "./output-schema-sanitize";
import { outputSchemaMetaSchema } from "./output-schema-meta";
import { extractionJsonSchema, validExtraction } from "./events-schema.fixture";

type Node = Record<string, any>;

/** `at(schema, "events", "[]", "age", "max")` - `[]` steps into `items`. */
const at = (schema: Node, ...path: string[]): Node =>
	path.reduce((node: Node, step) => {
		const next = step === "[]" ? node["items"] : node["properties"]?.[step];
		if (!next) throw new Error(`no node at "${step}"`);
		return next;
	}, schema);

/** What the example editor would report for `value` under `schema`. */
const lintValue = (schema: unknown, value: unknown): string[] => {
	const ajv = new Ajv({ allErrors: true });
	const ok = ajv.validate(toJsonSchema(schema as OutputSchema), value);
	return ok
		? []
		: (ajv.errors ?? []).map(
				(error) => `${error.dataPath || "(root)"} ${error.message}`,
			);
};

/** What the config editor would report for a schema in its raw JSON buffer. */
const lintSchema = (candidate: unknown): string[] => {
	const ajv = new Ajv({ allErrors: true });
	const ok = ajv.validate(outputSchemaMetaSchema(), candidate);
	return ok
		? []
		: (ajv.errors ?? []).map(
				(error) => `${error.dataPath || "(root)"} ${error.message}`,
			);
};

const dialect = () => asOutputSchema(extractionJsonSchema()) as Node;

/** A copy of the fixture value with one node replaced, for the negative cases. */
const withEvent = (patch: Record<string, unknown>) => {
	const value = validExtraction();
	Object.assign(value.events[0]!, patch);
	return value;
};

describe("JSON Schema (TypeBox) -> dialect", () => {
	test("converts to a schema the rest of the app accepts", () => {
		const schema = dialect();

		expect(schema).not.toBeNull();
		expect(Value.Check(OutputSchema, schema)).toBe(true);
		expect(explainOutputSchemaProblems(schema)).toEqual([]);
	});

	test("keeps integer fields integer, and nullable", () => {
		const max = at(dialect(), "events", "[]", "age", "max");

		// Read as "string" before, which is what made `"max": null` an error.
		expect(max["type"]).toBe("integer");
		expect(max["nullable"]).toBe(true);
	});

	test("keeps the note written on the union rather than the branch", () => {
		const event = at(dialect(), "events", "[]");

		// `orNull(AgeSchema, AGE_NOTE)` puts the description on the union; the
		// branch that survives the flattening has to carry it, or the field the
		// author annotated reaches the model with no annotation at all.
		expect(at(event, "age")["description"]).toContain('"4+"->min:4');
		expect(at(event, "age", "label")["description"]).toContain(
			"oryginalny zapis",
		);
		expect(at(event, "sub_slots")["description"]).toContain(
			"etapy wydarzenia",
		);
	});

	test("keeps formats, required lists and additionalProperties", () => {
		const event = at(dialect(), "events", "[]");

		expect(at(event, "date_start")["format"]).toBe("date");
		expect(at(event, "date_end")).toMatchObject({
			type: "string",
			format: "date",
			nullable: true,
		});
		expect(event["additionalProperties"]).toBe(false);
		expect(event["required"]).toContain("age");
		expect(at(event, "price")["required"]).toEqual([
			"free",
			"amount_pln",
			"note",
		]);
	});

	test("nullable objects and arrays keep their shape", () => {
		const event = at(dialect(), "events", "[]");

		expect(at(event, "age")).toMatchObject({
			type: "object",
			nullable: true,
		});
		expect(at(event, "sub_slots")).toMatchObject({
			type: "array",
			nullable: true,
		});
		expect(at(event, "sub_slots", "[]", "age")["nullable"]).toBe(true);
	});

	test("is idempotent, so converting on every read is safe", () => {
		const once = sanitizeToOutputSchema(extractionJsonSchema());

		expect(sanitizeToOutputSchema(once)).toEqual(once);
	});

	test("leaves a schema already in the dialect untouched", () => {
		const stored = {
			type: "object",
			properties: { n: { type: "integer", nullable: true, min: 0 } },
			required: ["n"],
		};

		// Identity, not just equality: the config tab decides whether to tell the
		// user their schema was converted by comparing references.
		expect(asOutputSchema(stored)).toBe(stored as never);
	});

	test("standard spellings become the dialect's", () => {
		const schema = asOutputSchema({
			type: "object",
			properties: {
				n: { type: "number", minimum: 1, maximum: 10 },
				s: { anyOf: [{ type: "string" }, { type: "null" }] },
				lit: { anyOf: [{ const: "a" }, { const: "b" }] },
			},
		}) as Node;

		expect(at(schema, "n")).toMatchObject({ min: 1, max: 10 });
		expect(at(schema, "s")).toMatchObject({ type: "string", nullable: true });
		expect(at(schema, "lit")).toMatchObject({
			type: "string",
			enum: ["a", "b"],
		});
	});

	test("a union of literals of one type becomes an enum", () => {
		// The workaround for `boolean | "maybe"` below: written this way the
		// dialect holds every value the union admits.
		const schema = asOutputSchema({
			type: "object",
			properties: {
				family_friendly: {
					anyOf: [{ const: "yes" }, { const: "no" }, { const: "maybe" }],
				},
			},
		}) as Node;

		expect(at(schema, "family_friendly")).toMatchObject({
			type: "string",
			enum: ["yes", "no", "maybe"],
		});
	});

	test("a union mixing a type with a literal keeps only the first branch", () => {
		// `Type.Union([Type.Boolean(), Type.Literal("maybe")])`. The dialect has
		// one `type` per node and no way to say "boolean or this string", so the
		// literal is dropped rather than the whole field. Pinned because it is
		// lossy: a value of "maybe" will not validate, and the fix is to model
		// the field as the three-way enum above.
		const family = at(dialect(), "events", "[]", "family_friendly");

		expect(family["type"]).toBe("boolean");
		expect(family["enum"]).toBeUndefined();
	});

	test("returns null for something that is not a schema at all", () => {
		expect(asOutputSchema(null)).toBeNull();
		expect(asOutputSchema("string")).toBeNull();
		expect(asOutputSchema({ description: "no type anywhere" })).toBeNull();
	});

	test("what it returns is always savable", () => {
		// `asOutputSchema` decides on its own whether a schema is already the
		// dialect, rather than running the backend's validator - that one pulls
		// TypeBox into the browser bundle. This is the invariant that lets it.
		const candidates: unknown[] = [
			extractionJsonSchema(),
			{ type: "object", properties: { a: { type: "string" } } },
			{ type: "object", properties: { a: { anyOf: [{ const: 1 }] } } },
			{ type: "array", items: { type: "number", minimum: 3 } },
			{ type: "string", enum: ["a", null] },
			{ properties: { a: { type: "string" } } },
			{ type: "array" },
			"nonsense",
			null,
		];

		for (const candidate of candidates) {
			const result = asOutputSchema(candidate);
			expect({
				candidate,
				savable: result === null || Value.Check(OutputSchema, result),
			}).toEqual({ candidate, savable: true });
		}
	});

	test("tells a dialect schema from a JSON Schema node by node", () => {
		expect(isOutputSchemaNode({ type: "string" })).toBe(true);
		expect(
			isOutputSchemaNode({
				type: "object",
				properties: { a: { type: "integer", nullable: true } },
			}),
		).toBe(true);
		// One `anyOf` deep inside is enough: the node has no `type`, and a
		// consumer reading `type` off it gets nothing.
		expect(
			isOutputSchemaNode({
				type: "object",
				properties: { a: { anyOf: [{ type: "string" }] } },
			}),
		).toBe(false);
		expect(isOutputSchemaNode({ type: "array" })).toBe(false);
		expect(isOutputSchemaNode({ type: "banana" })).toBe(false);
	});
});

describe("dialect -> JSON Schema", () => {
	test("renames min/max to the standard spellings", () => {
		const json = toJsonSchema({
			type: "integer",
			min: 0,
			max: 10,
		} as OutputSchema);

		// A provider (and Monaco) ignores `min`/`max` silently, so leaving them
		// meant the bounds were never enforced anywhere.
		expect(json).toEqual({ type: "integer", minimum: 0, maximum: 10 });
		expect(json["min"]).toBeUndefined();
	});

	test("expands nullable into a type union, enums included", () => {
		expect(
			toJsonSchema({ type: "string", nullable: true } as OutputSchema),
		).toEqual({ type: ["string", "null"] });

		expect(
			toJsonSchema({
				type: "string",
				enum: ["a", "b"],
				nullable: true,
			} as OutputSchema),
		).toEqual({ type: ["string", "null"], enum: ["a", "b", null] });
	});

	test("recurses through properties and items", () => {
		const json = toJsonSchema({
			type: "object",
			properties: {
				xs: { type: "array", items: { type: "integer", min: 1 } },
			},
		} as OutputSchema);

		expect((json as Node)["properties"]["xs"]["items"]).toEqual({
			type: "integer",
			minimum: 1,
		});
	});
});

describe("linting an example's expected output", () => {
	test("accepts a value written against the scenario's schema", () => {
		expect(lintValue(dialect(), validExtraction())).toEqual([]);
	});

	test("accepts null in every nullable position", () => {
		// The reported bug: `"max": null` under `integer | null`.
		const event = validExtraction().events[0]!;

		expect(event.age?.max).toBeNull();
		expect(event.sub_slots?.[1]?.age).toBeNull();
		expect(validExtraction().events[1]?.age).toBeNull();
		expect(lintValue(dialect(), validExtraction())).toEqual([]);
	});

	test("still rejects a wrong type in a nullable field", () => {
		const errors = lintValue(
			dialect(),
			withEvent({ age: { min: 4, max: "sierpien", label: null } }),
		);

		expect(errors.join("\n")).toContain(".events[0].age.max");
		expect(errors.join("\n")).toContain("integer");
	});

	test("rejects a string where an integer is expected", () => {
		expect(
			lintValue(dialect(), withEvent({ age: { min: "4", max: null, label: null } })),
		).not.toEqual([]);
		expect(
			lintValue(dialect(), withEvent({ age: { min: 4, max: null, label: null } })),
		).toEqual([]);
	});

	test("rejects a missing required field and an unknown one", () => {
		const missing = validExtraction();
		delete (missing.events[0] as Node)["town"];
		expect(lintValue(dialect(), missing).join("\n")).toContain("town");

		expect(
			lintValue(dialect(), withEvent({ colour: "red" })).join("\n"),
		).toContain("additional properties");
	});

	test("rejects a value under a nested array of objects", () => {
		const errors = lintValue(
			dialect(),
			withEvent({ sub_slots: [{ time: "12:00", label: 7, age: null }] }),
		);

		expect(errors.join("\n")).toContain(".events[0].sub_slots[0].label");
	});

	test("null is not accepted where the schema does not allow it", () => {
		expect(
			lintValue(dialect(), withEvent({ title: null })).join("\n"),
		).toContain(".events[0].title");
	});
});

describe("linting a schema in the config editor", () => {
	test("accepts the converted scenario schema with nothing to report", () => {
		expect(lintSchema(dialect())).toEqual([]);
	});

	test("accepts every keyword the dialect defines", () => {
		expect(
			lintSchema({
				type: "object",
				description: "root",
				additionalProperties: false,
				required: ["a"],
				properties: {
					a: {
						type: "string",
						format: "date",
						minLength: 1,
						maxLength: 10,
						pattern: "^x",
						nullable: true,
					},
					b: { type: "integer", min: 0, max: 9 },
					c: { type: "string", enum: ["x", "y"] },
					d: {
						type: "array",
						items: { type: "boolean" },
						minItems: 1,
						maxItems: 2,
						uniqueItems: true,
					},
				},
			}),
		).toEqual([]);
	});

	test("rejects a keyword that does not belong to the type", () => {
		expect(lintSchema({ type: "string", minItems: 1 })).not.toEqual([]);
		expect(lintSchema({ type: "integer", format: "date" })).not.toEqual([]);
	});

	test("rejects the JSON Schema constructs the dialect cannot express", () => {
		expect(
			lintSchema({ anyOf: [{ type: "string" }, { type: "null" }] }),
		).not.toEqual([]);
		expect(lintSchema({ type: "number", minimum: 1 })).not.toEqual([]);
	});

	test("never passes a schema the backend would reject", () => {
		// The editor and the store run on the same buffer in different places.
		// The editor may be stricter - it is the only thing that can tell you
		// `minimum` should be `min` - but it must never call a schema clean that
		// then fails to save, which is a green editor and a lost submit.
		const candidates: unknown[] = [
			dialect(),
			{ type: "string" },
			{ type: "object", properties: { a: { type: "integer", min: 1 } } },
			{ type: "array", items: { type: "string" }, minItems: 1 },
			{ type: "string", enum: ["a"], nullable: true },
			{ type: "string", minItems: 1 },
			{ type: "number", minimum: 1 },
			{ anyOf: [{ type: "string" }] },
			{ type: "banana" },
			{ description: "no type" },
		];

		for (const candidate of candidates) {
			if (lintSchema(candidate).length === 0) {
				expect({
					candidate,
					savable: Value.Check(OutputSchema, candidate),
				}).toEqual({ candidate, savable: true });
			}
		}
	});

	test("flags a standard keyword the dialect renamed", () => {
		// `Value.Check` tolerates these - a TypeBox object ignores properties it
		// does not declare - so the editor is the only place a typo'd or
		// standard-spelled keyword is visible before it silently does nothing.
		expect(Value.Check(OutputSchema, { type: "number", minimum: 1 })).toBe(
			true,
		);
		expect(lintSchema({ type: "number", minimum: 1 }).join("\n")).toContain(
			"additional properties",
		);
	});
});
