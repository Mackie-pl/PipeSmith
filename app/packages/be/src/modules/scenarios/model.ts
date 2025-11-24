import { t } from "elysia";

export namespace EvaluationScenarioModel {
  // Create scenario body validation
  export const createBody = t.Object({
    name: t.String({
      minLength: 1,
      maxLength: 255,
      description: "Name of the evaluation scenario",
    }),
  });
  export type createBody = typeof createBody.static;

  // Response model for scenario with relations
  export const scenarioWithRelationsResponse = t.Object({
    id: t.Integer(),
    name: t.String(),
    createdAt: t.Date(),
    examples: t.Array(
      t.Object({
        id: t.Integer(),
        input: t.String(),
        expectedOutputString: t.Union([t.String(), t.Null()]),
        expectedOutputJson: t.Any(),
        expectedOutputType: t.String(),
      })
    ),
    runs: t.Array(
      t.Object({
        id: t.Integer(),
        createdAt: t.Date(),
      })
    ),
    steps: t.Array(
      t.Object({
        id: t.Integer(),
        name: t.Union([t.String(), t.Null()]),
        systemPromptTemplate: t.Union([t.String(), t.Null()]),
        promptTemplate: t.Union([t.String(), t.Null()]),
        includeFiles: t.Boolean(),
      })
    ),
  });
  export type scenarioWithRelationsResponse =
    typeof scenarioWithRelationsResponse.static;

  // Error responses
  export const notFoundError = t.Literal("Evaluation scenario not found");
  export type notFoundError = typeof notFoundError.static;

  export const validationError = t.Object({
    error: t.String(),
    details: t.Optional(t.Any()),
  });
  export type validationError = typeof validationError.static;

  export const successResponse = t.Object({
    message: t.String(),
  });
  export type successResponse = typeof successResponse.static;
}
