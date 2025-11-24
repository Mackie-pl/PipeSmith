import { t } from "elysia";
import {
	Step,
	StepInputCreate,
	StepInputUpdate,
	StepPlain,
} from "@prismabox/Step";
import { PipelineVersionWarning } from "@prismabox/PipelineVersionWarning";
import { PipelineVersionError } from "@prismabox/PipelineVersionError";

export namespace PipelinesModel {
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
			dependsOnInput: t.Optional(
				t.Array(t.Union([t.Number(), t.String()])),
			),
			// versionType: t.Optional(t.UnionEnum(["major", "minor", "patch"])),
		}),
	]);
	export const updateStepsBody0 = t.Array(
		t.Union([StepInputCreate, updateExistingStepBody]),
	);

	const stepCreateWithNodeId = t.Composite([
		StepInputCreate,
		t.Object({
			nodeId: t.String(),
			dependsOnInput: t.Optional(
				t.Array(t.Union([t.Number(), t.String()])),
			),
			// versionType: t.Optional(t.UnionEnum(["major", "minor", "patch"])),
		}),
	]);
	// export const updateStepsBody = t.Array(
	// 	// t.Composite([
	// 	// t.Composite([
	// 	t.Union([stepCreateWithNodeId, updateExistingStepBody]),
	// 	// t.Object({
	// 	//   versionType: t.Optional(t.UnionEnum(["major", "minor", "patch"])),
	// 	// }),
	// 	// ])
	// 	//   t.Object({
	// 	//     //can send numbers for existing DB objects or strings for new nodes
	// 	//     dependsOnInput: t.Optional(t.Array(t.Union([t.Number(), t.String()]))),
	// 	//   }),
	// 	// ])
	// );

	export const updateStepsBody = t.Object({
		steps: t.Array(t.Union([stepCreateWithNodeId, updateExistingStepBody])),
		versionType: t.Optional(t.Enum(VersionType)),
		errors: t.Optional(t.Array(PipelineVersionError)),
		warnings: t.Optional(t.Array(PipelineVersionWarning)),
	});

	export const Layout = t.Object({
		x: t.Number(),
		y: t.Number(),
		width: t.Optional(t.Number()),
		height: t.Optional(t.Number()),
	});
}
//   // Define a DTO for Elysia validation
//   export const addItemBody = t.Composite([
//     ExampleInputCreate,
//     t.Object({
//       fileURLs: t.Optional(t.Array(t.String())),
//     }),
//   ]);

//   // Define it as TypeScript type
//   export type addItemBody = typeof addItemBody.static;

//   export const updateItemBody = t.Composite([
//     ExampleInputUpdate,
//     t.Object({
//       fileURLs: t.Optional(t.Array(t.String())),
//     }),
//   ]);

//   // Define it as TypeScript type
//   export type updateItemBody = typeof updateItemBody.static;

//   export const getItemsByScenarioIdBody = t.Object({
//     scenarioId: t.Optional(t.Number()),
//   });

//   export type getItemsByScenarioIdBody = typeof getItemsByScenarioIdBody.static;

//   // Repeat for other models
//   export const addItemResponse = t.Object({
//     item: t.Object({
//       id: t.Number(),
//       input: t.String(),
//       files: t.Optional(t.Array(Asset)),
//     }),
//   });

//   export type addItemResponse = typeof addItemResponse.static;
// }
