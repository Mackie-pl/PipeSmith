/**
 * Comparisons index — every dataset that has been run, and how far its
 * comparison has got.
 *
 * Built from one request for all runs rather than a request per scenario: the
 * runs already carry their scenario, so grouping here costs nothing and keeps
 * the page honest about scenarios that have runs but no scores yet.
 */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	resource,
} from '@angular/core';
import { RouterModule } from '@angular/router';

import {
	ExperimentsConnector,
	type ScoredRun,
} from '@admin/pages/experiments/experiments.connector';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';

const nanosToUsd = (
	nanos: string | number | bigint | null | undefined,
): number => (nanos === null || nanos === undefined ? 0 : Number(nanos) / 1e9);

const metricsOf = (run: ScoredRun): Record<string, number> | null => {
	const metrics = (run.metrics as { metrics?: Record<string, number> } | null)
		?.metrics;
	return metrics && typeof metrics === 'object' ? metrics : null;
};

interface ScenarioSummary {
	scenarioId: number;
	scenarioName: string;
	runs: number;
	scoredRuns: number;
	models: number;
	bestAccuracy: number | null;
	bestModel: string | null;
	totalCostUsd: number;
	lastRunAt: string | null;
}

@Component({
	selector: 'app-comparisons',
	templateUrl: './comparisons.component.html',
	styleUrl: './comparisons.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		...AntDesignComponents,
		RouterModule,
		NzEmptyModule,
		NzSpinModule,
		NzTableModule,
		NzToolTipModule,
	],
})
export class ComparisonsComponent {
	private connector = inject(ExperimentsConnector);

	runsResource = resource({
		// No scenario id: every run, grouped below.
		loader: () => this.connector.getScoredRuns(),
	});

	loading = computed(() => this.runsResource.isLoading());

	summaries = computed<ScenarioSummary[]>(() => {
		const runs = this.runsResource.value() ?? [];
		const byScenario = new Map<number, ScoredRun[]>();
		for (const run of runs) {
			const group = byScenario.get(run.scenarioId);
			if (group) group.push(run);
			else byScenario.set(run.scenarioId, [run]);
		}

		return [...byScenario.values()]
			.map((group) => {
				const scored = group.filter((run) => metricsOf(run) !== null);
				let bestAccuracy: number | null = null;
				let bestModel: string | null = null;
				for (const run of scored) {
					const accuracy = metricsOf(run)?.['accuracy'];
					if (typeof accuracy !== 'number') continue;
					if (bestAccuracy === null || accuracy > bestAccuracy) {
						bestAccuracy = accuracy;
						bestModel = run.modelName ?? `run #${run.id}`;
					}
				}
				const first = group[0]!;
				return {
					scenarioId: first.scenarioId,
					scenarioName: first.scenarioName,
					runs: group.length,
					scoredRuns: scored.length,
					models: new Set(
						group.map((run) => run.modelName).filter(Boolean),
					).size,
					bestAccuracy,
					bestModel,
					totalCostUsd: group.reduce(
						(sum, run) => sum + nanosToUsd(run.totalCostNano),
						0,
					),
					// `runs` arrives newest first.
					lastRunAt: first.createdAt ? String(first.createdAt) : null,
				};
			})
			.sort((a, b) => (b.lastRunAt ?? '').localeCompare(a.lastRunAt ?? ''));
	});

	formatUsd = (value: number): string => `$${value.toFixed(4)}`;

	formatAccuracy = (value: number | null): string =>
		value === null ? '—' : `${(value * 100).toFixed(1)}%`;
}
