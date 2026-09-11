import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	ElementRef,
	inject,
	input,
	linkedSignal,
	resource,
	signal,
	viewChild,
	DestroyRef,
} from '@angular/core';
import { DatePipe, LowerCasePipe, JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import type { Chart, ChartConfiguration } from 'chart.js';
import {
	ExperimentsConnector,
	type ScoredRun,
} from '@admin/pages/experiments/experiments.connector';
import { AntDesignComponents } from '@admin/shared/ant-design.imports';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTableModule } from 'ng-zorro-antd/table';
import {
	completedScoredRuns,
	costUsd,
	fieldDifferences,
	frontierIds,
	metricsOf,
	scoringDefinition,
	SHARE_METRICS,
	type ComparisonPoint,
	type MetricDirection,
} from './comparison-data';

@Component({
	selector: 'app-compare',
	templateUrl: './compare.component.html',
	styleUrl: './compare.component.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		...AntDesignComponents,
		FormsModule,
		DatePipe,
		JsonPipe,
		LowerCasePipe,
		RouterModule,
		NzAlertModule,
		NzSelectModule,
		NzSpinModule,
		NzTableModule,
	],
})
export class CompareComponent {
	scenarioId = input.required<number>();
	private connector = inject(ExperimentsConnector);
	private destroyRef = inject(DestroyRef);
	private canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
	private chart: Chart<'scatter'> | null = null;

	latestPerModel = signal(true);
	search = signal('');
	onlyFrontier = signal(false);
	sort = signal<'score' | 'cost' | 'newest'>('score');
	showAllUnscored = signal(false);
	runsResource = resource({
		params: () => this.scenarioId(),
		loader: ({ params }) => this.connector.getScoredRuns(params),
	});
	loading = computed(() => this.runsResource.isLoading());
	selectedRunId = signal<number | undefined>(undefined);
	resultPage = signal(1);
	resultsResource = resource({
		params: () => this.selectedRunId() ? { runId: this.selectedRunId()!, page: this.resultPage() } : undefined,
		loader: ({ params }) => this.connector.getRunResults(params.runId, params.page),
	});
	showOutputs(runId: number) {
		this.resultPage.set(1);
		this.selectedRunId.set(this.selectedRunId() === runId ? undefined : runId);
	}
	runs = computed(() =>
		this.runsResource.hasValue() ? this.runsResource.value() : [],
	);
	scoringDefinition = scoringDefinition;
	scoringDefinitions = computed(() => [...new Set(this.runs().filter(run => Object.keys(metricsOf(run)).length).map(scoringDefinition))]);
	selectedScoringDefinition = signal('');
	scoredRuns = computed(() => completedScoredRuns(
		this.runs().filter(run => !this.selectedScoringDefinition() || scoringDefinition(run) === this.selectedScoringDefinition()),
		this.latestPerModel(),
	));
	availableMetrics = computed(() =>
		[
			...new Set(
				this.scoredRuns().flatMap((run) => Object.keys(metricsOf(run))),
			),
		].sort(),
	);
	metric = linkedSignal<string[], string>({
		source: this.availableMetrics,
		computation: (available, previous) => {
			if (previous && available.includes(previous.value))
				return previous.value;
			return (
				['quality', 'accuracy', 'completeness', 'parsedShare'].find((name) =>
					available.includes(name),
				) ??
				available[0] ??
				'accuracy'
			);
		},
	});
	// Unknown metrics can be losses or errors: let the reviewer choose direction.
	direction = linkedSignal<MetricDirection>(() => {
		this.metric();
		return 'higher';
	});
	isShare = computed(() => SHARE_METRICS.has(this.metric()) || this.metric().startsWith('criterion_'));
	points = computed<ComparisonPoint[]>(() =>
		this.scoredRuns()
			.flatMap((run) => {
				const value = metricsOf(run)[this.metric()];
				if (value === undefined) return [];
				const cost = costUsd(run.totalCostNano);
				return [
					{
						run,
						label: run.modelName ?? run.experimentName,
						costPerExample:
							cost !== null && run.totalExamples > 0
								? cost / run.totalExamples
								: null,
						value,
					},
				];
			})
			.sort(
				(a, b) =>
					(b.value - a.value) *
						(this.direction() === 'higher' ? 1 : -1) ||
					(a.costPerExample ?? Infinity) -
						(b.costPerExample ?? Infinity),
			),
	);
	frontier = computed(() => frontierIds(this.points(), this.direction()));
	visiblePoints = computed(() => {
		const query = this.search().trim().toLowerCase();
		return this.points()
			.filter(
				(point) =>
					(!this.onlyFrontier() ||
						this.frontier().has(point.run.id)) &&
					`${point.label} ${point.run.id} ${point.run.experimentName}`
						.toLowerCase()
						.includes(query),
			)
			.sort((a, b) =>
				this.sort() === 'cost'
					? (a.costPerExample ?? Infinity) -
						(b.costPerExample ?? Infinity)
					: this.sort() === 'newest'
						? b.run.id - a.run.id
						: 0,
			);
	});
	chartPoints = computed(() =>
		this.visiblePoints().filter((point) => point.costPerExample !== null),
	);
	best = computed<ComparisonPoint | null>(() => this.points()[0] ?? null);
	cheapest = computed<ComparisonPoint | null>(
		() =>
			[...this.points()]
				.filter((p) => p.costPerExample !== null)
				.sort((a, b) => a.costPerExample! - b.costPerExample!)[0] ??
			null,
	);
	totalCost = computed(() =>
		this.runs().reduce(
			(sum, run) => sum + (costUsd(run.totalCostNano) ?? 0),
			0,
		),
	);
	unknownCostCount = computed(
		() =>
			this.runs().filter((run) => costUsd(run.totalCostNano) === null)
				.length,
	);
	unscoredRuns = computed(() =>
		this.runs().filter(
			(run) =>
				run.status !== 'COMPLETED' ||
				!Object.keys(metricsOf(run)).length,
		),
	);
	shownUnscoredRuns = computed(() =>
		this.showAllUnscored()
			? this.unscoredRuns()
			: this.unscoredRuns().slice(0, 6),
	);
	missingMetricCount = computed(
		() => this.scoredRuns().length - this.points().length,
	);

	baselineId = linkedSignal<ComparisonPoint[], number | null>({
		source: this.points,
		computation: (points, previous) =>
			points.some((p) => p.run.id === previous?.value)
				? previous!.value
				: (points[0]?.run.id ?? null),
	});
	candidateId = linkedSignal<
		{ points: ComparisonPoint[]; baselineId: number | null },
		number | null
	>({
		source: () => ({
			points: this.points(),
			baselineId: this.baselineId(),
		}),
		computation: ({ points, baselineId }, previous) =>
			points.some(
				(p) => p.run.id === previous?.value && p.run.id !== baselineId,
			)
				? previous!.value
				: (points.find((p) => p.run.id !== baselineId)?.run.id ?? null),
	});
	baseline = computed(
		() => this.points().find((p) => p.run.id === this.baselineId()) ?? null,
	);
	candidate = computed(
		() =>
			this.points().find((p) => p.run.id === this.candidateId()) ?? null,
	);
	pair = computed(() => {
		const baseline = this.baseline();
		const candidate = this.candidate();
		if (!baseline || !candidate) return null;
		return {
			baseline,
			candidate,
			delta: candidate.value - baseline.value,
			costDelta:
				baseline.costPerExample === null ||
				candidate.costPerExample === null
					? null
					: candidate.costPerExample - baseline.costPerExample,
			fields: fieldDifferences(baseline.run, candidate.run),
		};
	});

	formatValue(value: number | null): string {
		return value === null
			? '—'
			: this.isShare()
				? `${(value * 100).toFixed(1)}%`
				: value.toFixed(3);
	}
	formatDelta(value: number | null, share = this.isShare()): string {
		if (value === null) return '—';
		const rounded = Number(
			(value * (share ? 100 : 1)).toFixed(share ? 1 : 3),
		);
		return `${rounded > 0 ? '+' : ''}${rounded.toFixed(share ? 1 : 3)}${share ? ' pp' : ''}`;
	}
	formatUsd(value: number | null): string {
		return value === null
			? '—'
			: `$${value.toFixed(value < 0.01 && value !== 0 ? 6 : 4)}`;
	}
	formatNanos(value: string | number | bigint): string { return this.formatUsd(costUsd(value)); }
	totalUsd(run: ScoredRun): string {
		return this.formatUsd(costUsd(run.totalCostNano));
	}
	formatCostDelta(value: number | null): string {
		return value === null
			? '—'
			: `${value > 0 ? '+' : value < 0 ? '−' : ''}${this.formatUsd(Math.abs(value))}`;
	}
	formatField(value: number | null): string {
		return value === null ? '—' : `${(value * 100).toFixed(1)}%`;
	}
	fieldWidth(value: number | null): number {
		return Math.max(0, Math.min(100, (value ?? 0) * 100));
	}
	metricLabel(name: string): string {
		for (const run of this.scoredRuns()) {
			const label = (run.metrics as { metricLabels?: Record<string, unknown> } | null)?.metricLabels?.[name];
			if (typeof label === 'string' && label.trim()) return label;
		}
		return (name.charAt(0).toUpperCase() + name.slice(1)).replace(
			/([a-z])([A-Z])/g,
			'$1 $2',
		);
	}
	isImprovement(delta: number): boolean {
		return delta * (this.direction() === 'higher' ? 1 : -1) > 0;
	}
	resetFilters() {
		this.search.set('');
		this.onlyFrontier.set(false);
	}
	swapRuns() {
		const baseline = this.baselineId();
		this.baselineId.set(this.candidateId());
		this.candidateId.set(baseline);
	}

	modalOpen = signal(false);
	modelName = signal('');
	starting = signal(false);
	startError = signal<string | null>(null);
	pendingRun = linkedSignal<{
		runId: number;
		modelName: string;
		completed: number;
		total: number;
		status: string;
	} | null>(() => {
		this.scenarioId();
		return null;
	});
	awaitingScore = computed(() => {
		const pending = this.pendingRun();
		const run = this.runs().find((run) => run.id === pending?.runId);
		return (
			pending?.status === 'COMPLETED' &&
			(!run || !Object.keys(metricsOf(run)).length)
		);
	});
	openModal() {
		this.startError.set(null);
		this.modelName.set('');
		this.modalOpen.set(true);
	}
	async startRun() {
		const modelName = this.modelName().trim();
		if (!modelName || this.starting()) return;
		const scenarioId = this.scenarioId();
		this.starting.set(true);
		this.startError.set(null);
		try {
			const started = await this.connector.runWithModel({
				scenarioId,
				modelName,
			});
			if (this.destroyRef.destroyed || this.scenarioId() !== scenarioId)
				return;
			if (started.runId === null)
				throw new Error(
					'The experiment was created, but no run started. Open Experiments to inspect it before retrying.',
				);
			this.modalOpen.set(false);
			this.pendingRun.set({
				runId: started.runId,
				modelName,
				completed: 0,
				total: 0,
				status: 'PENDING',
			});
			this.runsResource.reload();
			void this.followRun(started.runId);
		} catch (error) {
			this.startError.set(
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			this.starting.set(false);
		}
	}
	private async followRun(runId: number) {
		const active = () =>
			!this.destroyRef.destroyed && this.pendingRun()?.runId === runId;
		const deadline = Date.now() + 15 * 60_000;
		while (active() && Date.now() < deadline) {
			await new Promise((resolve) => setTimeout(resolve, 3000));
			if (!active()) return;
			try {
				const { stats } = await this.connector.getRunStatus(runId);
				if (!active()) return;
				this.pendingRun.update((pending) =>
					pending
						? {
								...pending,
								status: stats.status,
								completed: stats.completedSteps,
								total: stats.totalSteps,
							}
						: null,
				);
				this.runsResource.reload();
				if (stats.status === 'FAILED' || stats.status === 'CANCELED')
					return;
				if (stats.status === 'COMPLETED') {
					for (let i = 0; i < 20 && active(); i++) {
						await new Promise((resolve) =>
							setTimeout(resolve, 3000),
						);
						if (!active()) return;
						const run = this.runs().find((run) => run.id === runId);
						if (run && Object.keys(metricsOf(run)).length) {
							this.pendingRun.set(null);
							return;
						}
						this.runsResource.reload();
					}
					return;
				}
			} catch {
				/* A transient connection failure can recover on the next poll. */
			}
		}
	}

	constructor() {
		effect((onCleanup) => {
			const canvas = this.canvas()?.nativeElement;
			const points = this.chartPoints();
			const frontier = this.frontier();
			const metric = this.metricLabel(this.metric());
			const isShare = this.isShare();
			const baselineId = this.baselineId();
			const candidateId = this.candidateId();
			let disposed = false;
			onCleanup(() => {
				disposed = true;
				this.chart?.destroy();
				this.chart = null;
			});
			if (!canvas) return;
			void import('chart.js').then(
				({
					Chart,
					ScatterController,
					PointElement,
					LinearScale,
					Tooltip,
				}) => {
					if (disposed) return;
					Chart.register(
						ScatterController,
						PointElement,
						LinearScale,
						Tooltip,
					);
					const config: ChartConfiguration<'scatter'> = {
						type: 'scatter',
						data: {
							datasets: [
								{
									label: metric,
									data: points.map((point) => ({
										x: point.costPerExample!,
										y: point.value,
									})),
									pointRadius: points.map((p) =>
										p.run.id === candidateId ||
										p.run.id === baselineId
											? 9
											: 6,
									),
									pointHoverRadius: 11,
									pointBackgroundColor: points.map((p) =>
										p.run.id === baselineId
											? '#2563eb'
											: p.run.id === candidateId
												? '#7c3aed'
												: frontier.has(p.run.id)
													? '#0d9488'
													: '#94a3b8',
									),
									pointBorderColor: '#fff',
									pointBorderWidth: 2,
								},
							],
						},
						options: {
							responsive: true,
							maintainAspectRatio: false,
							animation: false,
							onClick: (_event, elements) => {
								const point = points[elements[0]?.index];
								if (point && point.run.id !== this.baselineId())
									this.candidateId.set(point.run.id);
							},
							scales: {
								x: {
									type: 'linear',
									beginAtZero: true,
									title: {
										display: true,
										text: 'Cost per example · USD',
									},
									ticks: {
										callback: (value) =>
											`$${Number(value).toFixed(5)}`,
									},
									grid: { color: '#f1f5f9' },
								},
								y: {
									type: 'linear',
									title: { display: true, text: metric },
									ticks: isShare
										? {
												callback: (value) =>
													`${(Number(value) * 100).toFixed(0)}%`,
											}
										: {},
									grid: { color: '#f1f5f9' },
								},
							},
							plugins: {
								tooltip: {
									callbacks: {
										label: (item) => {
											const point =
												points[item.dataIndex];
											return `${point.label} · #${point.run.id}: ${this.formatValue(point.value)}, ${this.formatUsd(point.costPerExample)}/example`;
										},
									},
								},
							},
						},
					};
					this.chart = new Chart(canvas, config);
				},
			);
		});
	}
}
