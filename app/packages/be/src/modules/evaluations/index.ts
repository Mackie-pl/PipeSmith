import { Elysia, t, status } from 'elysia';
import { EvaluationDefinitionSchema } from '../../types/evaluation';
import * as service from './service';

const id = t.Numeric({ minimum: 1, multipleOf: 1 });
const revisionId = t.Integer({ minimum: 0 });
export const evaluations = new Elysia({ prefix: '/evaluations' })
  .onError(({ error }) => {
    if (error instanceof service.EvaluationError) return status(error.status as 400 | 404 | 409, { message: error.message });
    return undefined;
  })
  .get('/scenarios/:scenarioId', ({ params }) => service.getDefinition(params.scenarioId), { params: t.Object({ scenarioId: id }) })
  .put('/scenarios/:scenarioId', ({ params, body }) => service.saveDefinition(params.scenarioId, body.definition, body.baseRevisionId), {
    params: t.Object({ scenarioId: id }), body: t.Object({ definition: EvaluationDefinitionSchema, baseRevisionId: revisionId }),
  })
  .post('/preview', ({ body }) => {
    if (body.output === undefined) throw new service.EvaluationError('A candidate output is required');
    if (body.hasReference && body.expectedOutput === undefined) throw new service.EvaluationError('A reference answer is required when hasReference is true');
    return service.previewEvaluation(body.definition, { exampleId: 0, input: body.input ?? null, output: body.output, expectedOutput: body.expectedOutput ?? null, hasReference: body.hasReference, outputAvailable: true });
  }, {
    body: t.Object({ definition: EvaluationDefinitionSchema, input: t.Optional(t.Any()), output: t.Any(), expectedOutput: t.Optional(t.Any()), hasReference: t.Boolean() }),
  })
  .post('/runs/:runId', ({ params, body }) => service.startEvaluation(params.runId, body.revisionId), { params: t.Object({ runId: id }), body: t.Object({ revisionId: t.Optional(revisionId) }) })
  .get('/runs/:runId', ({ params }) => service.listEvaluations(params.runId), { params: t.Object({ runId: id }) })
  .get('/:id', ({ params, query }) => service.getEvaluation(params.id, query.page, query.pageSize, query.includeSamples === 'true'), {
    params: t.Object({ id }), query: t.Object({ page: t.Optional(t.Numeric({ minimum: 1, multipleOf: 1 })), pageSize: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })), includeSamples: t.Optional(t.Union([t.Literal('true'), t.Literal('false')])) }),
  })
  .post('/:id/review', ({ params, body }) => service.reviewEvaluation(params.id, body.reviewer, body.grades), {
    params: t.Object({ id }), body: t.Object({ reviewer: t.String({ minLength: 1, maxLength: 200 }), grades: t.Array(t.Object({ exampleId: t.Integer({ minimum: 1 }), criterionId: t.String(), score: t.Number({ minimum: 0, maximum: 100 }), explanation: t.String({ minLength: 1, maxLength: 8000 }) }), { minItems: 1, maxItems: 1000 }) }),
  })
  .post('/:id/publish', ({ params }) => service.publishEvaluation(params.id), { params: t.Object({ id }) });

export type Evaluations = typeof evaluations;
