import { prisma } from "../../db/db";
import { stepsSnapshotParser } from "./execution/helpers/parsers/steps-snapshot.parser";
import { CostProfile, HandlerType, Model, ModelVariant } from "@prisma/index";
import { LLMHandlerConfig } from "@be/types/handler.config";
import { Value } from "@sinclair/typebox/value";
import { MyError } from "@be/error-handling";
import { isEnum } from "@be/types/output-schema";
import { encoding_for_model } from "tiktoken";

export async function getRunCostEstimateForBatch(
	pipelineVersionId: number,
	scenarioId: number,
	experimentId?: number,
) {
	const pipelineVersionWithSteps = await prisma.pipelineVersion.findUnique({
		where: {
			id: pipelineVersionId,
		},
	});
	const scenario = await prisma.scenario.findUnique({
		where: {
			id: scenarioId,
		},
	});
	const scenarioExamplesCount = await prisma.example.count({
		where: {
			scenarioId,
		},
	});
	if (!scenario) {
		throw new Error("Scenario not found");
	}
	// for now, let's go through steps and process only LLM handler ones
	let minPerStep = 0n;
	let maxPerStep = 0n;
	const stepsSnapshot = stepsSnapshotParser(
		pipelineVersionWithSteps?.steps ?? [],
	);
	if (!stepsSnapshot) {
		return {
			min: 0,
			max: 0,
			unit: 'nanoUSD' as const,
			currency: 'USD' as const,
			nanoPerUsd: 1_000_000_000,
		};
	}

	// now, lets estimate min and max, taking into account prompt cst, completion cost and image input cost
	// take 4.5 chars per token estimate
	// TODO take into account other cost elements like web search, audio, etc.
	const CHARS_PER_TOKEN = 4.5;

	const modelsMap = new Map<
		number,
		| (ModelVariant & { costProfile: CostProfile | null; model: Model })
		| null
	>();
	for (const step of stepsSnapshot.steps) {
		if (step.handlerType === HandlerType.LLM) {
			const config = Value.Check(LLMHandlerConfig, step.handlerConfig)
				? step.handlerConfig
				: {};
			const modelVariantId = step.modelVariantId;
			if (!modelVariantId) continue;
			if (!modelsMap.get(modelVariantId)) {
				const modelVariant = await prisma.modelVariant.findUnique({
					where: {
						id: modelVariantId,
					},
					include: {
						costProfile: true,
						model: true,
					},
				});
				modelsMap.set(modelVariantId, modelVariant);
			}
			const modelVariant = modelsMap.get(modelVariantId);
			if (!modelVariant)
				throw new MyError("Model variant not found", 400);

			const prompt = config.promptTemplate ?? "{{text}}";
			const promptBaseLen = prompt.replace(/{{.*}}/g, "").length;
			const promptMinInputLen = scenario.minChars ?? 0;
			const promptMaxInputLen = scenario.maxChars ?? 0;
			const promptTokensMin =
				(promptBaseLen + promptMinInputLen) / CHARS_PER_TOKEN;
			const promptTokensMax =
				(promptBaseLen + promptMaxInputLen) / CHARS_PER_TOKEN;

			const promptCost = modelVariant.costProfile?.prompt ?? 0n; // nano $ per 1 token

			const minCompletionCostForStep =
				promptCost * BigInt(Math.round(promptTokensMin));

			const maxCompletionCostForStep =
				promptCost * BigInt(Math.round(promptTokensMax));
			minPerStep += minCompletionCostForStep;
			maxPerStep += maxCompletionCostForStep;

			// for kow, only single string input is possible to be put into prompt
			// later, we'd need to calc input tokens from each input slot inside prompt
			// TODO

			let completionTokensMin = 0;
			let completionTokensMax = 0;

			if (isEnum(step.outputSchema)) {
				const enc = encoding_for_model("gpt-4o");
				const tokensLenArr = step.outputSchema.enum
					.map((str) => enc.encode(str).length)
					.sort((a, b) => a - b);
				completionTokensMin = tokensLenArr[0];
				completionTokensMax = tokensLenArr[tokensLenArr.length - 1];
			} else {
				completionTokensMin = 0;
				completionTokensMax = Math.max(
					config.maxTokens ?? modelVariant.maxModelLen,
					0,
				);
			}
			const completionCost = modelVariant.costProfile?.completion ?? 0n; // nano $ per 1 token

			minPerStep += completionCost * BigInt(completionTokensMin);
			maxPerStep += completionCost * BigInt(completionTokensMax);
		}
	}

	// TODO cover cases of partial example selector
	return {
		min: Number(minPerStep * BigInt(scenarioExamplesCount)),
		max: Number(maxPerStep * BigInt(scenarioExamplesCount)),
		unit: 'nanoUSD' as const,
		currency: 'USD' as const,
		nanoPerUsd: 1_000_000_000,
	};
}

export const getRunCost = (
	tokens: { prompt: number; completion: number },
	costProfile: Partial<CostProfile> | undefined,
) => {
	if (!costProfile) return 0n;
	const promptCost = costProfile.prompt ?? 0n;
	const completionCost = costProfile.completion ?? 0n;
	return (
		promptCost * BigInt(tokens.prompt) +
		completionCost * BigInt(tokens.completion)
	);
};
