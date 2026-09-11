import { describe, expect, test } from 'bun:test';
import type { ScoredRun } from '../../experiments/experiments.connector';
import {
	completedScoredRuns,
	costUsd,
	fieldDifferences,
	frontierIds,
	metricsOf,
	type ComparisonPoint,
} from './comparison-data';

const run = (id: number, overrides: Partial<ScoredRun> = {}): ScoredRun =>
	({
		id,
		modelName: 'model-a',
		status: 'COMPLETED',
		createdAt: new Date(`2026-09-${String(id).padStart(2, '0')}`),
		metrics: { metrics: { accuracy: 0.9 } },
		...overrides,
	}) as ScoredRun;
const point = (
	id: number,
	costPerExample: number | null,
	value: number,
): ComparisonPoint => ({
	run: run(id),
	label: `model-${id}`,
	costPerExample,
	value,
});

describe('comparison decisions', () => {
	test('equal cost retains only the better score, while exact ties remain eligible', () => {
		const points = [
			point(1, 1, 0.7),
			point(2, 1, 0.9),
			point(3, 1, 0.9),
			point(4, 2, 0.9),
			point(5, 3, 1),
		];
		expect([...frontierIds(points, 'higher')]).toEqual([2, 3, 5]);
	});
	test('a lower-is-better metric reverses score dominance', () => {
		expect([
			...frontierIds(
				[point(1, 1, 0.7), point(2, 1, 0.9), point(3, 2, 0.1)],
				'lower',
			),
		]).toEqual([1, 3]);
	});
	test('unknown costs cannot appear as free efficient runs', () => {
		expect(costUsd(null)).toBeNull();
		expect(costUsd('not a cost')).toBeNull();
		expect(costUsd(-1)).toBeNull();
		expect(costUsd('0')).toBe(0);
		expect(costUsd(1_000_000n)).toBe(0.001);
		expect([
			...frontierIds([point(1, null, 1), point(2, 0, 0.9)], 'higher'),
		]).toEqual([2]);
	});
	test('latest scored selection ignores unfinished and malformed runs and sorts its input', () => {
		const runs = [
			run(1),
			run(5, { status: 'RUNNING' }),
			run(3),
			run(4, { metrics: { metrics: {} } }),
			run(2, { modelName: 'model-b' }),
		];
		expect(completedScoredRuns(runs, true).map((r) => r.id)).toEqual([
			3, 2,
		]);
		expect(completedScoredRuns(runs, false).map((r) => r.id)).toEqual([
			3, 2, 1,
		]);
		expect(runs[0].id).toBe(1);
	});
	test('only finite numeric scores become selectable metrics; zero is valid', () => {
		expect(
			metricsOf(
				run(1, {
					metrics: {
						metrics: {
							accuracy: 0,
							loss: 0.5,
							label: 'v2',
							invalid: null,
						},
					},
				}),
			),
		).toEqual({ accuracy: 0, loss: 0.5 });
		expect(metricsOf(run(1, { metrics: { metrics: [1, 2] } }))).toEqual({});
	});
	test('field comparison keeps one-sided fields missing and puts regressions first', () => {
		const baseline = run(1, {
			metrics: { fields: { date: 0.9, name: 0, onlyBaseline: 1 } },
		});
		const candidate = run(2, {
			metrics: { fields: { date: 0.6, name: 0.5, onlyCandidate: 1 } },
		});
		const fields = fieldDifferences(baseline, candidate);
		expect(fields.map((f) => f.field)).toEqual([
			'date',
			'name',
			'onlyBaseline',
			'onlyCandidate',
		]);
		expect(fields[0].delta).toBeCloseTo(-0.3);
		expect(fields[1].delta).toBe(0.5);
		expect(fields[2].candidate).toBeNull();
		expect(fields[2].delta).toBeNull();
		expect(fields[3].baseline).toBeNull();
	});
});
