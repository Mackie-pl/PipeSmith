# Scenario evaluation

`types/evaluation.ts` defines the shared validated contract; the UI and MCP use
the `/evaluations` API. Definitions are immutable revisions owned by a scenario.
Revision 0 is the built-in exact-match default. Saving requires the current
`baseRevisionId`, checked under a scenario row lock.

Each criterion has a stable ID, weight, JSON Pointer path (empty means the whole
answer), grader, pass threshold, and optional required-pass gate. Rule graders
produce 0 or 1. Human and LLM graders select an explicitly described rubric
level, normalized by its maximum. All criteria must be scored before an example
receives a weighted overall score. Missing references, failed pipeline outputs,
and grader failures remain unscored; a missing candidate field fails a rule.
Summaries report coverage separately
from the mean of fully scored examples.

Evaluation jobs snapshot the definition, judge configuration, final EXIT outputs,
and dataset references. New runs capture their input/reference dataset during run
preparation; legacy evaluations identify their fallback to current examples.
Human review creates a new evaluation with a source link. Publishing explicitly
replaces chart metrics and records provenance without altering grading history.

LLM judging reuses provider execution and pricing, with a 60-second request
timeout, a bounded prompt, and strict validation of returned levels/explanations.
Judge costs are separate from pipeline costs. The snapshot excludes credentials.
Only text/JSON is sent; image/PDF attachments are not included. Jobs currently run
in the single backend process. Startup marks interrupted jobs failed; users can
evaluate again. There is no automatic provider retry or automatic publication.

Apply `20260909120000_scenario_evaluation` with `bunx prisma migrate deploy`, then
generate the client with `bunx prisma generate` from `app/packages/be`.

Verification from that directory:

```powershell
bun test src/modules/evaluations/scoring.test.ts
$env:PIPESMITH_EVALUATION_DB_TEST = '1'
bun test src/modules/evaluations
```

Database tests create and remove their own fixtures. The judge integration test
uses a local mock provider through the real executor; it makes no paid LLM calls.
Run the experiment mock-based regressions separately to avoid their database
module mock replacing the real Prisma client. MCP contract and stdio tests run
with `bun run test:mcp` from `app`.
