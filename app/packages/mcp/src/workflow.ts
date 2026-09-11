import type { ApiClient } from "./client";
import { parseOutputSchema } from "./schema";

export interface SimplePipelineInput {
  name: string;
  scenarioId: number;
  modelId: number;
  modelVariantId: number;
  systemPrompt: string;
  promptTemplate: string;
  temperature: number;
  maxTokens: number;
  schemaType: "node-output-schema" | "json-object";
  attachFiles: "auto" | "none" | "images" | "documents";
}

interface Pipeline {
  id: number;
  scenarioId: number;
  versions: { id: number; errors?: string[] }[];
}

export async function createSimplePipeline(api: ApiClient, input: SimplePipelineInput, existingPipelineId?: number) {
  const { item: scenario } = await api.get<{ item: { expectedOutputSchema: unknown } | null }>(`/scenarios/item/${input.scenarioId}`);
  if (!scenario) throw new Error("Scenario not found.");
  const outputSchema = parseOutputSchema(scenario.expectedOutputSchema);
  const models = await api.get<{ id: number; variants: { id: number }[] }[]>("/models");
  if (!models.some(model => model.id === input.modelId && model.variants.some(v => v.id === input.modelVariantId))) {
    throw new Error("Model/variant pair not found. Use list_models to choose a configured variant.");
  }
  const { pipeline } = existingPipelineId ? { pipeline: { id: existingPipelineId } } : await api.post<{ pipeline: { id: number } }>("/pipelines", {
    name: input.name, scenario: { connect: { id: input.scenarioId } },
  });
  try {
    const { data: steps } = await api.get<{ data: { id: number; handlerType: string }[] }>(`/pipelines/${pipeline.id}/steps`);
    const entry = steps.find(step => step.handlerType === "ENTRY");
    const exit = steps.find(step => step.handlerType === "EXIT");
    if (!entry || !exit || (!existingPipelineId && steps.length !== 2)) throw new Error("Expected a simple pipeline containing ENTRY and EXIT.");
    const llm = steps.find(step => step.handlerType === 'LLM');
    const result = await api.put<{ version: { id: number; version: string } }>(`/pipelines/${pipeline.id}/steps`, {
      versionType: "minor", errors: [], warnings: [],
      steps: [
        { id: entry.id, name: "Input", handlerType: "ENTRY", inputSchema: {}, outputSchema: { type: "object" }, handlerConfig: {}, layout: { x: 0, y: 100 }, dependsOnInput: [] },
        {
          ...(llm ? { id: llm.id } : { nodeId: "extract" }), name: "Extract", handlerType: "LLM",
          pipeline: { connect: { id: pipeline.id } },
          model: { connect: { id: input.modelId } },
          modelVariant: { connect: { id: input.modelVariantId } },
          inputSchema: {}, outputSchema, layout: { x: 350, y: 100 }, dependsOnInput: [entry.id],
          handlerConfig: {
            systemPrompt: input.systemPrompt, promptTemplate: input.promptTemplate,
            temperature: input.temperature, maxTokens: input.maxTokens,
            schemaType: input.schemaType, attachFiles: input.attachFiles,
          },
        },
        { id: exit.id, name: "Output", handlerType: "EXIT", inputSchema: {}, outputSchema: { type: "object" }, handlerConfig: { validateAgainstScenario: true }, layout: { x: 700, y: 100 }, dependsOnInput: [llm?.id ?? "extract"] },
      ],
    });
    return { pipelineId: pipeline.id, pipelineVersionId: result.version.id, version: result.version.version };
  } catch (error) {
    throw new Error(`Pipeline ${pipeline.id} was created but configuration failed. Inspect it with get_pipeline before creating another. ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}

export async function createExperiment(api: ApiClient, input: {
  name: string; scenarioId: number; pipelineId: number; pipelineVersionId: number;
}) {
  const { item: pipeline } = await api.get<{ item: Pipeline | null }>(`/pipelines/${input.pipelineId}`);
  if (!pipeline || pipeline.scenarioId !== input.scenarioId) throw new Error("Pipeline does not belong to the specified scenario.");
  const version = pipeline.versions.find(v => v.id === input.pipelineVersionId);
  if (!version) throw new Error("Pipeline version does not belong to the specified pipeline.");
  if (version.errors?.length) throw new Error(`Pipeline version has validation errors: ${version.errors.join(", ")}`);
  return api.post("/experiments", {
    name: input.name,
    scenario: { connect: { id: input.scenarioId } },
    pipeline: { connect: { id: input.pipelineId } },
    pipelineVersion: { connect: { id: input.pipelineVersionId } },
  });
}
