import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, resource, signal } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { ModelSelector } from '@admin/shared/components/model-selector/model-selector';
import { ExperimentsConnector } from '@admin/pages/experiments/experiments.connector';
import type { ModelSelection } from '@admin/types/types';
import { DEFAULT_EVALUATION, parseEvaluation, type EvaluationCriterion, type EvaluationDefinition, type ExampleEvaluation, type HumanGrade } from '@be/types/evaluation';
import { EvaluationService } from './evaluation.service';

@Component({
  selector: 'app-evaluation',
  imports: [FormsModule, DatePipe, JsonPipe, RouterLink, NzButtonModule, NzAlertModule, NzInputModule, NzSpinModule, ModelSelector],
  templateUrl: './evaluation.component.html',
  styleUrl: './evaluation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EvaluationComponent {
  scenarioId = input.required<number>();
  initialRunId = input<string>();
  private service = inject(EvaluationService);
  private experiments = inject(ExperimentsConnector);
  config = resource({ params: this.scenarioId, loader: ({ params }) => this.service.getDefinition(params) });
  draft = linkedSignal(() => structuredClone(this.config.value()?.definition ?? DEFAULT_EVALUATION));
  jsonMode = signal(false);
  jsonText = signal('');
  busy = signal(false);
  error = signal('');
  notice = signal('');
  hasLlm = computed(() => this.draft().criteria.some(c => c.grader === 'llm'));
  judgeSelection = computed<ModelSelection>(() => {
    const id = this.draft().judge?.modelVariantId;
    return id ? { variantId: id, modelId: 0, modelName: '' } : 'null';
  });
  runs = resource({ params: this.scenarioId, loader: ({ params }) => this.experiments.getScoredRuns(params) });
  finishedRuns = computed(() => (this.runs.value() ?? []).filter(r => ['COMPLETED', 'FAILED', 'CANCELED'].includes(r.status)));
  selectedRunId = linkedSignal(() => {
    const requested = Number(this.initialRunId());
    return this.finishedRuns().find(r => r.id === requested)?.id ?? this.finishedRuns()[0]?.id;
  });
  history = resource({ params: this.selectedRunId, loader: ({ params }) => this.service.history(params) });
  selectedEvaluationId = signal<number | undefined>(undefined);
  page = signal(1);
  details = resource({
    params: () => this.selectedEvaluationId() ? { id: this.selectedEvaluationId()!, page: this.page() } : undefined,
    loader: ({ params }) => this.service.results(params.id, params.page),
  });
  previewInput = '{"text":"Sample input"}';
  previewOutput = '"spam"';
  previewReference = '"spam"';
  previewHasReference = true;
  previewResult = signal<ExampleEvaluation | undefined>(undefined);
  hasHumanReview = computed(() => this.details.value()?.definition.criteria.some(c => c.grader === 'human') ?? false);
  reviewer = '';
  humanGrades: Record<string, { score: number | null; explanation: string }> = {};
  constructor() {
    effect(() => { this.draft(); this.jsonText(); this.previewResult.set(undefined); });
    effect(onCleanup => {
      if (this.details.value()?.status === 'RUNNING') {
        const timer = setTimeout(() => { this.details.reload(); this.history.reload(); }, 1500);
        onCleanup(() => clearTimeout(timer));
      }
    });
    effect(() => { this.selectedRunId(); this.selectedEvaluationId.set(undefined); this.page.set(1); });
    effect(() => {
      const details = this.details.value();
      this.humanGrades = {};
      for (const row of details?.results ?? []) {
        for (const criterion of details?.definition.criteria ?? []) {
          if (criterion.grader === 'human') {
            const old = row.criteria.find(c => c.criterionId === criterion.id);
            this.humanGrades[`${row.exampleId}:${criterion.id}`] = { score: old?.score ?? null, explanation: old?.status === 'scored' ? old.explanation : '' };
          }
        }
      }
    });
  }
  touch() { this.draft.update(value => structuredClone(value)); }
  definition(): EvaluationDefinition { return parseEvaluation(this.jsonMode() ? JSON.parse(this.jsonText()) : this.draft()); }
  dirty() {
    try { return JSON.stringify(this.definition()) !== JSON.stringify(this.config.value()?.definition); }
    catch { return true; }
  }
  setJsonMode(enabled: boolean) {
    if (enabled) this.jsonText.set(JSON.stringify(this.draft(), null, 2));
    else {
      try { this.draft.set(parseEvaluation(JSON.parse(this.jsonText()))); }
      catch (e) { this.error.set(this.message(e)); return; }
    }
    this.jsonMode.set(enabled); this.error.set('');
  }
  setJudge(selection: ModelSelection) {
    this.draft.update(d => ({ ...d, judge: selection === 'null' ? undefined : { modelVariantId: selection.variantId, temperature: d.judge?.temperature ?? 0, maxTokens: d.judge?.maxTokens ?? 1000 } }));
  }
  addCriterion(rubric = false) {
    const criterion: EvaluationCriterion = { id: `criterion_${Date.now()}`, name: rubric ? 'Answer quality' : 'Field correctness', description: rubric ? 'How well does the answer satisfy the request?' : '', grader: rubric ? 'human' : 'exact', path: '', weight: 1, required: false, passThreshold: 1, requiresReference: !rubric,
      levels: rubric ? [{ score: 0, description: 'Does not satisfy the request' }, { score: 1, description: 'Partially satisfies the request' }, { score: 2, description: 'Fully satisfies the request' }] : [] };
    this.draft.update(d => ({ ...d, criteria: [...d.criteria, criterion] }));
  }
  removeCriterion(index: number) { this.draft.update(d => ({ ...d, criteria: d.criteria.filter((_, i) => i !== index) })); }
  changeGrader(c: EvaluationCriterion) {
    if (c.grader === 'llm' || c.grader === 'human') {
      if (!c.levels.length) c.levels = [{ score: 0, description: 'Does not meet the criterion' }, { score: 1, description: 'Meets the criterion' }];
    } else { c.requiresReference = true; c.levels = []; }
    if (c.grader === 'numeric') c.tolerance ??= 0;
    else delete c.tolerance;
    this.touch();
  }
  addLevel(c: EvaluationCriterion) { c.levels.push({ score: Math.max(...c.levels.map(l => l.score)) + 1, description: '' }); this.touch(); }
  removeLevel(c: EvaluationCriterion, index: number) { c.levels.splice(index, 1); this.touch(); }
  async save() {
    await this.perform(async () => {
      await this.service.save(this.scenarioId(), this.config.value()!.revisionId, this.definition());
      this.config.reload(); this.notice.set('Saved a new evaluation revision. Existing evaluations are unchanged.');
    });
  }
  async preview() {
    await this.perform(async () => {
      this.previewResult.set(await this.service.preview(this.definition(), JSON.parse(this.previewInput), JSON.parse(this.previewOutput), this.previewHasReference ? JSON.parse(this.previewReference) : null, this.previewHasReference));
    });
  }
  async evaluate() {
    await this.perform(async () => {
      if (this.dirty()) throw new Error('Save the evaluation definition before grading a run');
      const result = await this.service.evaluate(this.selectedRunId()!, this.config.value()!.revisionId);
      this.openEvaluation(result.evaluationId); this.history.reload();
    });
  }
  openEvaluation(id: number) { this.page.set(1); this.selectedEvaluationId.set(id); }
  sample(exampleId: number) { return this.details.value()?.samples?.find(s => s.exampleId === exampleId); }
  canReview(exampleId: number, criterion: EvaluationCriterion) {
    const sample = this.sample(exampleId);
    const result = this.details.value()?.results.find(e => e.exampleId === exampleId)?.criteria.find(c => c.criterionId === criterion.id);
    return sample?.outputAvailable && (!criterion.requiresReference || sample.hasReference) && (result?.status === 'scored' || result?.explanation === 'Awaiting human review');
  }
  async submitReview() {
    await this.perform(async () => {
      const grades: HumanGrade[] = Object.entries(this.humanGrades).filter(([, value]) => value.score !== null).map(([key, value]) => {
        const [exampleId, criterionId] = key.split(':');
        return { exampleId: Number(exampleId), criterionId, score: Number(value.score), explanation: value.explanation };
      });
      if (!grades.length) throw new Error('Select at least one human score');
      const result = await this.service.review(this.selectedEvaluationId()!, this.reviewer, grades);
      this.openEvaluation(result.evaluationId); this.history.reload(); this.notice.set('Review saved as a new evaluation.');
    });
  }
  async publish() {
    await this.perform(async () => { await this.service.publish(this.selectedEvaluationId()!); this.notice.set('Published this evaluation to the comparison chart.'); });
  }
  formatScore(value: number | null | undefined) { return value == null ? 'Unscored' : `${(value * 100).toFixed(1)}%`; }
  usd(value: unknown) { return `$${(Number(value ?? 0) / 1e9).toFixed(6)}`; }
  private message(error: unknown) { return error instanceof Error ? error.message : (error as { message?: string })?.message ?? 'Request failed'; }
  private async perform(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.notice.set('');
    try { await action(); } catch (e) { this.error.set(this.message(e)); }
    finally { this.busy.set(false); }
  }
}
