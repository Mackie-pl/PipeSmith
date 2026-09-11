import type { ScoredRun } from '../../experiments/experiments.connector';

export type MetricDirection = 'higher' | 'lower';
export interface ComparisonPoint {
	run: ScoredRun;
	label: string;
	costPerExample: number | null;
	value: number;
}

export const SHARE_METRICS = new Set([
	'accuracy',
	'completeness',
	'parsedShare',
	'validShare',
	'quality',
	'coverage',
	'passRate',
]);

/** Scorers own the metric vocabulary. Ignore metadata and malformed values. */
export function numericRecord(value: unknown): Record<string, number> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
	return Object.fromEntries(
		Object.entries(value).filter(
			(entry): entry is [string, number] =>
				typeof entry[1] === 'number' && Number.isFinite(entry[1]),
		),
	);
}

export function metricsOf(run: ScoredRun): Record<string, number> {
	return numericRecord(
		(run.metrics as { metrics?: unknown } | null)?.metrics,
	);
}

export function scoringDefinition(run: ScoredRun): string {
	const payload = run.metrics as { scorer?: string; labels?: Record<string, string> } | null;
	if (payload?.scorer === 'scenario-evaluation') return `Scenario revision ${payload.labels?.evaluationRevision ?? 'unknown'}`;
	return payload?.scorer ?? 'External scores';
}

export function fieldsOf(run: ScoredRun): Record<string, number> {
	return numericRecord((run.metrics as { fields?: unknown } | null)?.fields);
}

export function costUsd(
	nanos: string | number | bigint | null | undefined,
): number | null {
	if (nanos === null || nanos === undefined) return null;
	const value = Number(nanos) / 1e9;
	return Number.isFinite(value) && value >= 0 ? value : null;
}

export function completedScoredRuns(
	runs: ScoredRun[],
	latest: boolean,
): ScoredRun[] {
	const sorted = runs
		.filter(
			(run) =>
				run.status === 'COMPLETED' &&
				Object.keys(metricsOf(run)).length > 0,
		)
		.sort(
			(a, b) =>
				new Date(b.createdAt).getTime() -
					new Date(a.createdAt).getTime() || b.id - a.id,
		);
	if (!latest) return sorted;
	const seen = new Set<string>();
	return sorted.filter((run) => {
		const key = run.modelName ?? `run-${run.id}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** Equal points are both eligible; equal cost with a worse score is dominated. */
export function frontierIds(
	points: ComparisonPoint[],
	direction: MetricDirection,
): Set<number> {
	return new Set(
		points
			.filter(
				(point) =>
					point.costPerExample !== null &&
					!points.some((other) => {
						if (
							other.costPerExample === null ||
							point.costPerExample === null
						)
							return false;
						const scoreDifference =
							(other.value - point.value) *
							(direction === 'higher' ? 1 : -1);
						return (
							other.costPerExample <= point.costPerExample &&
							scoreDifference >= 0 &&
							(other.costPerExample < point.costPerExample ||
								scoreDifference > 0)
						);
					}),
			)
			.map((point) => point.run.id),
	);
}

export function fieldDifferences(baseline: ScoredRun, candidate: ScoredRun) {
	const left = fieldsOf(baseline);
	const right = fieldsOf(candidate);
	return [...new Set([...Object.keys(left), ...Object.keys(right)])]
		.map((field) => ({
			field,
			baseline: left[field] ?? null,
			candidate: right[field] ?? null,
			delta:
				left[field] === undefined || right[field] === undefined
					? null
					: right[field] - left[field],
		}))
		.sort(
			(a, b) =>
				(a.delta ?? Infinity) - (b.delta ?? Infinity) ||
				a.field.localeCompare(b.field),
		);
}
