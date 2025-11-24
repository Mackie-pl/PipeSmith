import { t } from "elysia";
import { StepInputCreate, StepInputUpdate } from "@prismabox/Step";
import { ValidationErrorCodeSchema } from "./execution/types/error.types";

/**
 * Version bump types for semantic versioning
 */
export const VersionType = {
	MAJOR: "major" as const,
	MINOR: "minor" as const,
	PATCH: "patch" as const,
} as const;

export const updateExistingStepBody = t.Composite([
	StepInputUpdate,
	t.Object({
		id: t.Number(),
		dependsOnInput: t.Optional(t.Array(t.Union([t.Number(), t.String()]))),
		versionType: t.Optional(t.UnionEnum(["major", "minor", "patch"])),
	}),
]);
export const updateStepsBody0 = t.Array(
	t.Union([StepInputCreate, updateExistingStepBody]),
);

const stepCreateWithNodeId = t.Composite([
	StepInputCreate,
	t.Object({
		nodeId: t.String(),
		dependsOnInput: t.Optional(t.Array(t.Union([t.Number(), t.String()]))),
		versionType: t.Optional(t.UnionEnum(["major", "minor", "patch"])),
	}),
]);
export const updateStepsBody = t.Array(
	// t.Composite([
	// t.Composite([
	t.Union([stepCreateWithNodeId, updateExistingStepBody]),
	// t.Object({
	//   versionType: t.Optional(t.UnionEnum(["major", "minor", "patch"])),
	// }),
	// ])
	//   t.Object({
	//     //can send numbers for existing DB objects or strings for new nodes
	//     dependsOnInput: t.Optional(t.Array(t.Union([t.Number(), t.String()]))),
	//   }),
	// ])
);

export const ValidationErrCountsObj = t.Partial(
	t.Record(ValidationErrorCodeSchema, t.Number()),
);
