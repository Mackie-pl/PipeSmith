import { Injectable, inject } from '@angular/core';
import { treaty } from '@elysiajs/eden';
import { EdenConfigService } from '@admin/shared/eden.config';
import type { Evaluations } from '@be/modules/evaluations';
import type { EvaluationDefinition, HumanGrade } from '@be/types/evaluation';

@Injectable({ providedIn: 'root' })
export class EvaluationService {
  private config = inject(EdenConfigService);
  private api = treaty<Evaluations>(this.config.baseUrl, this.config.config).evaluations;
  private unwrap<T>(response: { data: T | null; error: unknown }): T {
    if (response.error || response.data === null) throw new Error('The evaluation request failed');
    return response.data;
  }
  async getDefinition(scenarioId: number) { return this.unwrap(await this.api.scenarios({ scenarioId }).get()); }
  async save(scenarioId: number, baseRevisionId: number, definition: EvaluationDefinition) {
    return this.unwrap(await this.api.scenarios({ scenarioId }).put({ baseRevisionId, definition }));
  }
  async preview(definition: EvaluationDefinition, input: unknown, output: unknown, expectedOutput: unknown, hasReference: boolean) {
    return this.unwrap(await this.api.preview.post({ definition, input, output, expectedOutput, hasReference }));
  }
  async evaluate(runId: number, revisionId: number) { return this.unwrap(await this.api.runs({ runId }).post({ revisionId })); }
  async history(runId: number) { return this.unwrap(await this.api.runs({ runId }).get()); }
  async results(id: number, page = 1) { return this.unwrap(await this.api({ id }).get({ query: { page, pageSize: 20, includeSamples: 'true' } })); }
  async review(id: number, reviewer: string, grades: HumanGrade[]) { return this.unwrap(await this.api({ id }).review.post({ reviewer, grades })); }
  async publish(id: number) { return this.unwrap(await this.api({ id }).publish.post()); }
}
