import { StepCleared } from "@be/types/step";
import { JsonValue } from "@prisma/runtime/library";
import { Value } from "@sinclair/typebox/value";

export const stepsSnapshotParser = (steps: JsonValue) => {
	return typeof steps === "object" && !Array.isArray(steps)
		? {
				steps: Array.isArray(steps?.["steps"])
					? steps["steps"]
							.map((obj) => {
								if (Value.Check(StepCleared, obj)) return obj;
								console.log(
									"Invalid step format:",
									// obj,
									// StepPlain,
								);
								for (const error of Value.Errors(
									StepCleared,
									obj,
								)) {
									console.log(error);
								}
								return null;
							})
							.filter((obj) => obj !== null)
					: [],
				snapshotAt: steps?.["snapshotAt"],
				totalSteps: steps?.["totalSteps"],
			}
		: null;
};
