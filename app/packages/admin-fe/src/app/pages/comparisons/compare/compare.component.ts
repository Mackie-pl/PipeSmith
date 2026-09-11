/**
 * Compare tab — every run of this scenario as one point of cost against one
 * point of quality.
 *
 * The two axes come from different places on purpose. Cost is the platform's:
 * it made the calls and billed them, so `totalCostNano` is authoritative.
 * Quality is not, and cannot be — deciding whether an extraction matches the
 * ground truth needs the dataset's own notion of equality, which no generic
 * runner has. So a scorer publishes numbers onto the Run
 * (PUT /experiments/runs/:id/metrics) and this view plots whatever it finds.
 *
 * That is why the Y axis is a picker rather than a fixed field: the component
 * never hardcodes "accuracy". It offers whatever numeric metrics the runs
 * actually carry, so a scorer can add one without touching the frontend.
 */
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	input,
	resource,
	signal,
	viewChild,
} from '@angular/core';
import { LowerCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import type Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js/auto';

import {
	ExperimentsConnector,
	type ScoredRun,
} from '@admin/pages/experiments/experiments.connector';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';

/**
 * 1e9 nanos = 1 USD.
 *
 * Typed for `bigint` as well as `string`: Prisma's type says bigint and Eden
 * carries that type through, but the backend patches `BigInt.prototype.toJSON`
 * so the value actually arrives as a string. `Number()` accepts both, and at
 * fractions of a cent there is nothing for it to lose.
 */
const nanosToUsd = (
	nanos: string | number | bigint | null | undefined,
): number => (nanos === null || nanos === undefined ? 0 : Number(nanos) / 1e9);

/** Metrics that are shares of 1 and read better as percentages. Anything not
 *  listed is drawn as its own number, so an unknown metric still plots. */
const SHARE_METRICS = new Set([
	'accuracy',
	'completeness',
	'parsedShare',
	'validShare',
]);

/** Preferred Y axis, first one present wins. Purely a starting position — the
 *  picker lists everything the runs carry. */
const PREFERRED_METRIC = ['accuracy', 'completeness', 'parsedShare'];

interface Point {
	run: ScoredRun;
	label: string;
	costPerExample: number;
	value: number | null;
}

@Component({
	selector: 'app-compare',
	templateUrl: './compare.component.html',
	styleUrl: './compare.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		...AntDesignComponents,
		FormsModule,
		LowerCasePipe,
		RouterModule,
		NzAlertModule,
		NzEmptyModule,
		NzSelectModule,
		NzSpinModule,
		NzTableModule,
		NzToolTipModule,
	],
})
export class CompareComponent {
	scenarioId = input.required<number>();

	private connector = inject(ExperimentsConnector);
	private canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
	private chart: Chart | null = null;

	metric = signal<string>('accuracy');

	/**
	 * On by default: a scenario accumulates runs of the same model from before
	 * and after every fix to the prompt, the schema or the harness, and the old
	 * ones are not a second opinion — they are a different experiment wearing the
	 * same model name. Off shows the full history, which is what you want when
	 * asking whether a change helped.
	 */
	latestPerModel = signal(true);

	runsResource = resource({
		params: () => this.scenarioId(),
		loader: ({ params }) => this.connector.getScoredRuns(params),
	});

	loading = computed(() => this.runsResource.isLoading());
	runs = computed(() => this.runsResource.value() ?? []);

	scoredRuns = computed(() => {
		const scored = this.runs().filter((run) => this.metricsOf(run) !== null);
		if (!this.latestPerModel()) return scored;
		// `runs` arrives newest first, so the first sighting of a model is its
		// most recent run. Runs with no model name keep their own identity.
		const seen = new Set<string>();
		return scored.filter((run) => {
			const key = run.modelName ?? `run-${run.id}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
	});

	/** Runs that cost money and carry no score — listed under the chart rather
	 *  than dropped, so an unscored sweep is visible instead of just absent. */
	unscoredRuns = computed(() =>
		this.runs().filter((run) => this.metricsOf(run) === null),
	);

	/** Newest few only: a scenario that has been swept a dozen times collects
	 *  failed and abandoned runs, and an unbounded list would bury the chart. */
	shownUnscoredRuns = computed(() => this.unscoredRuns().slice(0, 8));

	// --- run another model ---------------------------------------------------

	modalOpen = signal(false);
	modelName = signal('');
	starting = signal(false);
	startError = signal<string | null>(null);

	/** The run started from this page, followed until it lands. */
	pendingRun = signal<{
		runId: number;
		modelName: string;
		completed: number;
		total: number;
		status: string;
	} | null>(null);

	/**
	 * A finished run that carries no score yet.
	 *
	 * This is the honest end of the loop: the platform can run a model and price
	 * it, but quality is published by a scorer that knows the dataset, so a fresh
	 * run reaches the chart only once something scores it. Rather than spin
	 * forever, the page says so and hands over the command.
	 */
	awaitingScore = computed(() => {
		const pending = this.pendingRun();
		if (!pending || pending.status === 'RUNNING' || pending.status === 'PENDING') {
			return null;
		}
		const run = this.runs().find((candidate) => candidate.id === pending.runId);
		return run && this.metricsOf(run) === null ? pending : null;
	});

	openModal() {
		this.startError.set(null);
		this.modelName.set('');
		this.modalOpen.set(true);
	}

	async startRun() {
		const modelName = this.modelName().trim();
		if (!modelName) return;
		this.starting.set(true);
		this.startError.set(null);
		try {
			const started = await this.connector.runWithModel({
				scenarioId: this.scenarioId(),
				modelName,
			});
			this.modalOpen.set(false);
			if (started.runId === null) {
				this.startError.set('The experiment was created but no run started.');
				return;
			}
			this.pendingRun.set({
				runId: started.runId,
				modelName,
				completed: 0,
				total: 0,
				status: 'PENDING',
			});
			void this.followRun(started.runId);
		} catch (error) {
			this.startError.set(
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			this.starting.set(false);
		}
	}

	/**
	 * Poll until the run lands, then reload.
	 *
	 * Polling rather than the run WebSocket: this page has no other reason to
	 * hold a socket, and the reload has to happen on *metrics* appearing, which
	 * the socket does not announce — a scorer writes them out of band. So it
	 * keeps checking for a while after the run itself is done.
	 */
	private async followRun(runId: number) {
		const deadline = Date.now() + 15 * 60_000;
		for (;;) {
			await new Promise((resolve) => setTimeout(resolve, 3000));
			if (Date.now() > deadline) return;

			let status: string;
			let completed = 0;
			let total = 0;
			try {
				const response = await this.connector.getRunStatus(runId);
				status = response.stats.status;
				completed = response.stats.completedSteps;
				total = response.stats.totalSteps;
			} catch {
				continue;
			}

			this.pendingRun.update((pending) =>
				pending ? { ...pending, status, completed, total } : pending,
			);
			this.runsResource.reload();

			if (status !== 'RUNNING' && status !== 'PENDING') {
				// The run is done; keep reloading for a short while so a score
				// published seconds later still lands on the chart on its own.
				for (let i = 0; i < 20; i += 1) {
					await new Promise((resolve) => setTimeout(resolve, 3000));
					this.runsResource.reload();
					const run = this.runs().find((candidate) => candidate.id === runId);
					if (run && this.metricsOf(run) !== null) {
						this.pendingRun.set(null);
						return;
					}
				}
				return;
			}
		}
	}

	hiddenUnscoredCount = computed(
		() => this.unscoredRuns().length - this.shownUnscoredRuns().length,
	);

	/** Every numeric metric any run carries, so the axis picker follows the
	 *  scorer instead of this file. */
	availableMetrics = computed(() => {
		const names = new Set<string>();
		for (const run of this.scoredRuns()) {
			for (const [name, value] of Object.entries(this.metricsOf(run) ?? {})) {
				if (typeof value === 'number' && Number.isFinite(value)) names.add(name);
			}
		}
		return [...names].sort();
	});

	points = computed<Point[]>(() =>
		this.scoredRuns()
			.map((run) => ({
				run,
				label: run.modelName ?? `run #${run.id}`,
				costPerExample:
					run.totalExamples > 0
						? nanosToUsd(run.totalCostNano) / run.totalExamples
						: nanosToUsd(run.totalCostNano),
				value: this.metricValue(run, this.metric()),
			}))
			.filter((point) => point.value !== null)
			.sort((a, b) => (b.value ?? 0) - (a.value ?? 0)),
	);

	/**
	 * The cheapest run at or above each quality level — the frontier a model has
	 * to be on to be worth choosing. Anything not on it is beaten outright by
	 * something both cheaper and better, which is the one comparison this whole
	 * page exists to make.
	 */
	frontier = computed(() => {
		const sorted = [...this.points()].sort(
			(a, b) => a.costPerExample - b.costPerExample,
		);
		const best: Point[] = [];
		let ceiling = -Infinity;
		for (const point of sorted) {
			if ((point.value ?? 0) > ceiling) {
				best.push(point);
				ceiling = point.value ?? 0;
			}
		}
		return new Set(best.map((point) => point.run.id));
	});

	isShare = computed(() => SHARE_METRICS.has(this.metric()));

	formatValue = (value: number | null): string => {
		if (value === null) return '—';
		return this.isShare() ? `${(value * 100).toFixed(1)}%` : value.toFixed(3);
	};

	formatUsd = (value: number): string => `$${value.toFixed(6)}`;

	/** What the whole run cost, formatted. Kept here rather than in the template
	 *  so the bigint/string ambiguity is handled in exactly one place. */
	totalUsd = (run: ScoredRun): string =>
		this.formatUsd(nanosToUsd(run.totalCostNano));

	/** Per-field agreement for one run, worst first — the "why" behind a low
	 *  score, which a single number can never carry. */
	weakestFields(run: ScoredRun): { field: string; value: number }[] {
		const fields = (run.metrics as { fields?: Record<string, number> } | null)
			?.fields;
		if (!fields) return [];
		return Object.entries(fields)
			.filter(([, value]) => typeof value === 'number')
			.sort((a, b) => a[1] - b[1])
			.slice(0, 5)
			.map(([field, value]) => ({ field, value }));
	}

	/** Command that scores the pending run, for copying into a terminal. */
	scoreCommand = computed(() => {
		const pending = this.pendingRun();
		return pending
			? `bun eval/poster-eval/cli.ts score ${pending.runId} --publish`
			: '';
	});

	private metricsOf(run: ScoredRun): Record<string, number> | null {
		const metrics = (run.metrics as { metrics?: Record<string, number> } | null)
			?.metrics;
		return metrics && typeof metrics === 'object' ? metrics : null;
	}

	private metricValue(run: ScoredRun, name: string): number | null {
		const value = this.metricsOf(run)?.[name];
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	}

	constructor() {
		// Follow the data: if the default metric is not among the published ones,
		// switch to the first preference that is, so the chart is never blank
		// merely because a scorer named things differently.
		effect(() => {
			const available = this.availableMetrics();
			if (available.length === 0 || available.includes(this.metric())) return;
			const fallback =
				PREFERRED_METRIC.find((name) => available.includes(name)) ??
				available[0];
			this.metric.set(fallback);
		});

		effect(async () => {
			const canvas = this.canvas()?.nativeElement;
			const points = this.points();
			const isShare = this.isShare();
			const metric = this.metric();
			const frontier = this.frontier();
			if (!canvas) return;

			const {
				Chart,
				ScatterController,
				PointElement,
				LinearScale,
				Tooltip,
			} = await import('chart.js');
			Chart.register(ScatterController, PointElement, LinearScale, Tooltip);

			this.chart?.destroy();
			const config: ChartConfiguration = {
				type: 'scatter',
				data: {
					datasets: [
						{
							label: metric,
							data: points.map((point) => ({
								x: point.costPerExample,
								y: point.value ?? 0,
							})),
							pointRadius: 7,
							pointHoverRadius: 9,
							// On the frontier vs beaten outright, in the same colours
							// the run banner already uses for pass and fail.
							pointBackgroundColor: points.map((point) =>
								frontier.has(point.run.id)
									? 'rgba(75, 192, 192, 1)'
									: 'rgba(255, 99, 132, 0.85)',
							),
						},
					],
				},
				options: {
					responsive: true,
					maintainAspectRatio: false,
					scales: {
						x: {
							type: 'linear',
							title: { display: true, text: 'cost per example (USD)' },
							ticks: {
								callback: (value) => `$${Number(value).toFixed(5)}`,
							},
						},
						y: {
							type: 'linear',
							title: { display: true, text: metric },
							ticks: isShare
								? { callback: (value) => `${(Number(value) * 100).toFixed(0)}%` }
								: {},
						},
					},
					plugins: {
						tooltip: {
							callbacks: {
								label: (item) => {
									const point = points[item.dataIndex];
									if (!point) return '';
									const value = isShare
										? `${((point.value ?? 0) * 100).toFixed(1)}%`
										: String(point.value);
									return `${point.label} — ${metric} ${value}, ${this.formatUsd(
										point.costPerExample,
									)}/example`;
								},
							},
						},
					},
				},
			};
			this.chart = new Chart(canvas, config);
		});
	}
}
