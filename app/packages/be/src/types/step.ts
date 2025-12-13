import { Step } from "@prismabox/Step";
import { t } from "elysia";
import { OutputSchema } from "./output-schema";

export const StepCleared = t.Composite([
	t.Omit(Step, [
		"pipelineId",
		"pipeline",
		"RunStep",
		"dependsOn",
		"dependentOf",
		"model",
		"modelVariant",
		"outputSchema",
	]),
	t.Object({
		dependsOn: t.Array(t.Object({ id: t.Number() })),
		dependentOf: t.Array(t.Object({ id: t.Number() })),
		model: t.Nullable(t.Object({ id: t.Number(), name: t.String() })),
		modelVariant: t.Nullable(
			t.Object({
				id: t.Number(),
				model: t.Object({ id: t.Number(), name: t.String() }),
				provider: t.Object({ id: t.Number(), name: t.String() }),
			}),
		),
		outputSchema: OutputSchema,
	}),
]);
