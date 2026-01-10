import { t } from "elysia";

export const ExampleGenSchema = t.Object({
	test_cases: t.Array(
		t.Object({
			input: t.Any(),
			expected_output: t.Any(),
		}),
	),
});

export type ExampleGenSchema = typeof ExampleGenSchema.static;
