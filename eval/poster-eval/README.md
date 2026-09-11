# poster-eval

Compares OpenRouter models on one task: **Polish event poster → structured JSON**,
scored on cost, completeness, and agreement with hand-written ground truth.

Everything runs against the local PipeSmith backend. No dependencies beyond Bun.

```bash
bun eval/poster-eval/cli.ts help
```

## Layout, and why it is split this way

```
src/           core — pure functions, JSON in / JSON out, never prints
  client.ts    HTTP + TLS + secret redaction
  schema.ts    the event contract, wire-form stripping, canonical ordering
  series.ts    `repeat` expanded and compressed - the calendar-poster encoding
  models.ts    catalog browsing and pinning
  dataset.ts   scenario, examples, poster upload, labels
  pipeline.ts  ENTRY -> LLM -> EXIT construction and per-model retargeting
  sweep.ts     run one scenario across many models
  score.ts     completeness / accuracy / cost per model
  index.ts     the public surface
cli.ts         arg parsing and ALL output formatting
labels/        ground-truth builders + generated <exampleId>.json
```

The split is the point. `src/` never writes to stdout and never calls
`process.exit`, so **an MCP server is a thin wrapper, not a rewrite**: import
`src/index.ts`, map each exported function to a tool, and let the MCP layer own
serialisation exactly as `cli.ts` owns text formatting. If you add to `src/`,
keep it printing-free.

## Typical run

```bash
bun eval/poster-eval/cli.ts setup      # scenario schema + pipeline
bun eval/poster-eval/cli.ts upload     # posters -> Examples (idempotent)
bun eval/poster-eval/cli.ts labels     # what still needs ground truth
bun eval/poster-eval/cli.ts models --max-cost 0.5 --strict-only
bun eval/poster-eval/cli.ts pin google/gemini-2.5-flash-lite
bun eval/poster-eval/cli.ts sweep --models google/gemini-2.5-flash-lite,openai/gpt-5-nano --wait
bun eval/poster-eval/cli.ts score 12 13 --publish
```

`--publish` writes each score onto its Run, which is what the admin UI's
**Comparisons** section charts (`/comparisons/<scenarioId>`). Without it the runs
still appear there, listed as unscored — they cost money and nobody judged them.

To make that automatic, leave the watcher running:

```bash
bun eval/poster-eval/cli.ts watch
```

It scores and publishes every finished run nobody has scored. That is what makes
the Comparisons page's **Run another model** button feel like one action: the
platform starts the run and prices it, the watcher supplies the quality number,
and the point appears on the chart on its own a few seconds later. Without a
watcher the run still lands — it just sits in the unscored list with the command
to score it.

`sweep` spends real money on the provider key. `models` and `pin` do not.

After changing the contract (`labels/scenario-output-schema.json` or the
builders), push both halves — the schema is not installed by `setup`, and labels
live in the backend, not in the files:

```bash
bun eval/poster-eval/labels/build-scenario-schema.ts
bun eval/poster-eval/labels/build-labels.ts
bun eval/poster-eval/labels/build-beach-calendar.ts
bun eval/poster-eval/cli.ts set-schema eval/poster-eval/labels/scenario-output-schema.wrapped.json
for id in 3 4 5 6 7 8; do bun eval/poster-eval/cli.ts label $id eval/poster-eval/labels/$id.json; done
```

## Backend facts this tool encodes

Discovered the hard way; they are the reason the code looks like it does.

- **Connect to `https://localhost:3000`, not `pipesmith.localhost`.** The cert's
  SAN covers `localhost`, `*.pipesmith.localhost` and `127.0.0.1`, but
  `pipesmith.localhost` only resolves after `scripts/init.sh` writes the hosts
  entry. The CA is read from `certs/ca.pem` and passed inline per request, so no
  `NODE_EXTRA_CA_CERTS` and no admin rights are needed.
- **`GET /providers` and `GET /models` return `Provider.apiKey` in plaintext**,
  unauthenticated. `client.ts` redacts `apiKey`/`encryptedKey` from every
  response centrally. This is a band-aid — the field should not be serialised.
- **`Experiment.paramOverrides` is dead.** It is stored and copied but never read
  at execution, so a model cannot be overridden per-experiment. The model lives
  on the `Step` inside a `PipelineVersion` snapshot, which is why a sweep must
  retarget the step and re-PUT to mint a version per model — and why it must run
  sequentially.
- **`PUT /pipelines/:id/steps` deletes any step missing from the array.** Always
  send the whole graph. It returns `{steps, version}`, so the new
  `pipelineVersionId` comes back directly.
- **Steps take relation connects, not raw ids.** `modelId` / `modelVariantId` are
  a 422; send `model: {connect:{id}}` and `modelVariant: {connect:{id}}`. Note
  `Model.id` and `ModelVariant.id` are different numbers.
- **`GET /pipelines/:id/steps` wraps in `data`**, while other list routes use
  `items` or a bare array.
- **Example `inputData` must be a string or a single-key `{text}` object.**
  `exampleInputCharsCount` throws `NOT IMPLEMENTED` for any other object, so
  `POST /examples/item` 500s on multi-key JSON despite `inputDataType: "JSON"`
  being advertised. Input context is therefore stored as a JSON *string*.
- **`POST /pipelines` auto-creates the ENTRY and EXIT steps** plus a first
  version, so only the LLM step needs building.
- **The LLM step schema must satisfy `OutputSchema` or no schema is sent at
  all.** `executeLLMRequest` attaches `response_format` only when
  `Value.Check(OutputSchema, step.outputSchema)` passes, and skips it silently
  otherwise (executor.ts). A TypeBox wire schema with `anyOf` always fails, so
  the run degrades to freeform while `schemaType: "node-output-schema"` still
  claims strict json_schema — the exact confound this eval is supposed to
  control for. Both the scenario and the step therefore carry the same
  OutputSchema-compatible schema.
- **A bad scenario schema used to fail silently and look like data loss.**
  `GET /scenarios/item/:id` ran `Value.Check(OutputSchema, ...)` and substituted
  **null** when the stored schema did not match — so an incompatible schema
  wrote with a 200, echoed back in the PUT response, and read as null forever,
  presenting in the UI as a broken scenario with no diagnostic.

  **Fixed.** Those reads now return the stored schema as-is plus
  `expectedOutputSchemaValid` and `expectedOutputSchemaErrors`, the latter
  naming the offending keyword and its path
  (`explainOutputSchemaProblems` in `be/src/types/output-schema.ts`, since
  `Value.Errors` can only say "Expected union value" at the root of a recursive
  union). Branch on the validity flag, not on the value being non-null.
  `setScenarioSchema` still verifies the round trip as a belt-and-braces check.

  `OutputSchema` accepts only number/integer/string/boolean/array/object plus
  `enum`, `description` and per-type keywords. **No `anyOf`, `const`,
  `type: "null"`, or `additionalProperties`** — so a TypeBox-derived wire schema
  with nullable unions can never live there. Keep the scenario schema flat (see
  `labels/scenario-output-schema.json`) and let the LLM step's `outputSchema`
  carry the strict one. Note its numeric bounds are `min`/`max`, **not** JSON
  Schema's `minimum`/`maximum`.
- **ENTRY and EXIT need a valid `outputSchema`, or the run dies claiming a
  cycle.** Execution reads the PipelineVersion snapshot through
  `stepsSnapshotParser`, which runs `Value.Check(StepCleared, step)` and
  **silently drops** any step that fails. `StepCleared` types `outputSchema` as
  `OutputSchema`, and both `null` and `{}` fail it — every branch of that union
  requires `type`. The backend creates ENTRY and EXIT with no schema, so both
  vanish from the plan, the LLM step is left depending on a step that no longer
  exists, and Kahn's algorithm reports the shortfall as **`Circular dependency
  detected in pipeline`** — on a graph that is a straight line. `pipeline.ts`
  therefore sends `{type: "object"}` for any step without a schema of its own.
  Cost of learning this: one failed sweep, and an error naming neither the real
  step nor the real problem.
- **Strict mode wants `additionalProperties: false` on EVERY object.** OpenAI
  rejects the request outright — "In context=('properties','followups','items'),
  'additionalProperties' is required to be supplied and to be false" — while
  Gemini, Qwen and Mistral accept the same schema without it. Leave it off and
  the sweep does not fail loudly; it just excludes one vendor from the
  comparison. `build-scenario-schema.ts` closes the envelope and the followup
  object for that reason.
- **Nothing computes quality.** The backend measures cost (`Run.totalCostNano`)
  and per-example validity, but accuracy needs the dataset's own notion of
  equality — this one has to expand recurrence rules on both sides first — so no
  generic runner can produce it. `Run.metrics` is an opaque JSON column for
  whoever can: `score --publish` writes there, and the **Comparisons** section of
  the admin UI plots cost from the platform against whatever metrics it finds.
  Adding a metric needs no migration and no frontend change; the axis picker
  reads whatever the runs carry.
- **The EXIT comparison used to crash on `null`.** `typeof null` is "object", so
  a model answering `null` where ground truth holds an object or array passed the
  type check in `compareWithExpected` and reached `validateObject`/`validateArray`,
  which do `Object.keys(actual)` and `actual.length` — TypeError, step FAILED, no
  output stored, and the scorer reads the whole example as unparseable. Any
  nullable schema triggers it on the first empty optional field, which is to say
  constantly: it cost `gpt-5-nano` 3 of 6 posters and dropped `qwen3-vl-8b` from
  45.9% to 18.9% accuracy — a number that says nothing about either model.
  **Fixed** in `exit.ts`: null is compared as a value and mismatches are reported,
  not thrown. Re-score any run recorded before that fix; the old numbers are the
  bug, not the model.
- **The SCRIPT handler is stubbed off.** `execute()` returns an error before
  doing anything and `validateConfig()` always returns invalid, so normalisation
  cannot yet be done as a pipeline step (see "Ordering" below).

## Eval-design decisions

- **Ordering.** `OutputHandler.validateArray` compares arrays strictly
  positionally (`actual[i]` vs `expected[i]`, no alignment). A poster listing 72
  events extracted correctly but in another order would score as almost entirely
  wrong. Both labels and model output are therefore sorted by
  `date_start, time_start, title` before comparison, and the same ordering is
  stated in the prompt. The architecturally right fix is a normalisation step in
  the pipeline itself — blocked until the SCRIPT handler exists.
- **Recurrence is scored expanded, stored compressed.** The contract carries
  `repeat` ("codziennie", or `pn,wt,sr…`) so a weekly activity on a calendar
  poster is one event with a date range instead of thirty. It is compression on
  the wire only - upstream expands it into single-day records the moment
  extraction returns - so `score.ts` expands **both sides** before comparing.
  Otherwise the eval would grade an encoding choice: a model that compresses
  against a written-out label would score near zero with nothing wrong in its
  data. Ground truth is stored compressed because that is the form a human can
  review in the example editor (example 5 is 18 rows instead of 72).

  The labels are compressed **by `compressSeries`, never by hand**. A group
  collapses only when the rhythm reproduces its printed dates exactly, so the
  beach calendar's every-other-Wednesday sensory classes (1, 15, 29 July) stay
  three separate events - `sr` would silently promise the 8th and the 22nd. Two
  dates are left alone as well (`MIN_SERIES`): a weekend event printed in both
  cells is a date range, not a recurrence. Neither floor constrains the models,
  which are free to compress from two.
- **Reference date is pinned** (`POSTER_EVAL_REFERENCE_DATE`, default
  `2026-06-01`). The prompt inherits production's *"pomiń wydarzenia zakończone
  przed dzisiejszą datą"*, so a reference date after the posters' events makes
  the empty array the correct answer for every one of them. It must sit before
  the event dates, or the eval scores date filtering instead of extraction.
- **`source_url` is not scored.** A poster cannot carry its own provenance; it is
  passed in as input context so the model has something to copy rather than
  invent. `followups` is likewise not scored.
- **Temperature 0.** A model comparison should not also measure sampling noise.
- **Output cap at 32k, measured not guessed.** The 72-event beach calendar sets
  the floor. `gemini-2.5-flash-lite` truncated on it at 8000 and again at 16000 —
  the second time reported as `Property name must be a string literal`, which
  reads like a bad model rather than a short leash. Raising the cap to 32000 took
  the *same model* from 5/6 posters to 6/6, accuracy 30.6% → 39.6%, and mean
  event-count error 14.3 → 2.3. Any run below that cap is measuring the harness.
  Output tokens bill as generated, so the headroom is free on every other poster.
- **A run fires all six posters at once, which some providers refuse.**
  `createExecutionPlan` puts every example of a layer in one batch, so a run is
  six concurrent calls to the same model — and `mistral-small-3.2-24b` answered
  429 on five of six, even when swept alone. The resulting 4.2% is a rate limit,
  not a model. The platform has the switch for this (`Provider.noParallel`
  serialises a whole provider) and `ModelVariant.noParallel` exists per model but
  **nothing reads it** — `run-service.ts` only checks the provider. Until that is
  wired up, read any run whose failures are 429s as *not measured*.
- **`schemaType` follows the model.** Models advertising `structured_outputs` get
  strict `node-output-schema`; the rest get `json-object`. Without this you
  measure structured-output support rather than extraction quality — record which
  mode each model got when reading results.

## Scoring

`completeness` needs no labels — the share of scorable fields the model actually
filled (null and `""` both count as absent). Available the moment a sweep ends,
and enough to eliminate weak models.

`accuracy` is field-level agreement with ground truth over the canonical
ordering, computed after `repeat` is expanded on both sides. Events missed or
invented are charged as fully wrong via `eventCountError`, so finding 1 of 72
events cannot score 100%.

The `emit/evt` column is events written over events after expansion. It is not a
quality number - read it next to `$/poster`, because compressing a calendar is
purely an output-token saving. A model that sets `repeat` but omits `date_end`
shows up here as a large event shortfall, which is exactly what production does
with such a record: it refuses to guess the range and the entry stays one-off.

`score --json` emits per-example and per-field detail; the text output flags the
weakest fields per run, which is what tells you *why* a cheap model is cheap.

## The dataset

Six posters, 102 labeled events, deliberately uneven. `stored` is rows in the
label file, `expanded` is events after `repeat` is expanded — scoring uses the
second, review uses the first:

| id | poster | stored | expanded | what it tests |
|----|--------|--------|----------|---------------|
| 3 | Happy Bus | 1 | 1 | multi-day event, free admission, a real followup URL |
| 4 | Odyseja małego bohatera | 1 | 1 | `sub_slots` — a 9-item programme that must **not** become 9 events |
| 5 | Kalendarz na plaży | 18 | 72 | dense two-month grid; 8 weekday rhythms, 4 themed Saturdays are containers with sub-slots, and one every-other-Wednesday class that must **not** become a rhythm |
| 6 | Letnie półkolonie | 2 | 2 | one poster split into two `turnus` events, price and age ranges |
| 7 | Mały Broadway | 1 | 1 | **no year printed** — year must be inferred from the reference date |
| 8 | Lato z Biblioteką | 18 | 25 | two-month calendar; venue differs per row (library vs Ptasi Park); one clean weekly rhythm among irregular dates |

Labels are generated by the builders in `labels/`, not hand-typed, because
transcription errors in ground truth are invisible and poison every number
downstream. Re-run them after editing:

```bash
bun eval/poster-eval/labels/build-labels.ts
bun eval/poster-eval/labels/build-beach-calendar.ts
```

Review them in the PipeSmith UI before trusting a sweep — they were written by a
model reading the images, and that is exactly the thing being evaluated.
