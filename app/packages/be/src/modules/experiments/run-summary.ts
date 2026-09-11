/** Persisted step facts, shared by status, result projection and comparisons. */
export const summaryStepSelect = {
  exampleId: true, status: true, outputValid: true, duration: true,
  step: { select: { handlerType: true } },
  llmData: { select: { costNano: true, totalTokens: true } },
} as const;

interface SummaryStep {
  exampleId: number;
  status: string;
  outputValid: boolean | null;
  duration: number | null;
  step: { handlerType: string };
  llmData: { costNano: bigint | null; totalTokens: number | null } | null;
}

export function summarizeSteps(steps: SummaryStep[]) {
  const examples = new Map<number, SummaryStep[]>();
  for (const step of steps) examples.set(step.exampleId, [...(examples.get(step.exampleId) ?? []), step]);
  let executionFailedExamples = 0;
  let executionSucceededExamples = 0;
  let groundTruthMismatchExamples = 0;
  let outputValidationFailedExamples = 0;
  for (const group of examples.values()) {
    if (group.some(s => s.status === 'FAILED')) executionFailedExamples++;
    else if (group.every(s => s.status === 'COMPLETED') && group.some(s => s.step.handlerType === 'EXIT')) executionSucceededExamples++;
    if (group.some(s => s.step.handlerType === 'EXIT' && s.status === 'COMPLETED' && s.outputValid === false)) groundTruthMismatchExamples++;
    if (group.some(s => s.step.handlerType !== 'EXIT' && s.outputValid === false)) outputValidationFailedExamples++;
  }
  return {
    executionFailedExamples, executionSucceededExamples, groundTruthMismatchExamples, outputValidationFailedExamples,
    totalCostNano: steps.reduce((sum, s) => sum + (s.llmData?.costNano ?? 0n), 0n),
    totalTokens: steps.reduce((sum, s) => sum + (s.llmData?.totalTokens ?? 0), 0),
  };
}
