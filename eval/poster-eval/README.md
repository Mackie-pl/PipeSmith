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
bun eval/poster-eval/cli.ts score 12 13
```

`sweep` spends real money on the provider key. `models` and `pin` do not.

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
- **Reference date is pinned** (`POSTER_EVAL_REFERENCE_DATE`, default
  `2026-06-01`). The prompt inherits production's *"pomiń wydarzenia zakończone
  przed dzisiejszą datą"*, so a reference date after the posters' events makes
  the empty array the correct answer for every one of them. It must sit before
  the event dates, or the eval scores date filtering instead of extraction.
- **`source_url` is not scored.** A poster cannot carry its own provenance; it is
  passed in as input context so the model has something to copy rather than
  invent. `followups` is likewise not scored.
- **Temperature 0.** A model comparison should not also measure sampling noise.
- **`schemaType` follows the model.** Models advertising `structured_outputs` get
  strict `node-output-schema`; the rest get `json-object`. Without this you
  measure structured-output support rather than extraction quality — record which
  mode each model got when reading results.

## Scoring

`completeness` needs no labels — the share of scorable fields the model actually
filled (null and `""` both count as absent). Available the moment a sweep ends,
and enough to eliminate weak models.

`accuracy` is field-level agreement with ground truth over the canonical
ordering. Events missed or invented are charged as fully wrong via
`eventCountError`, so finding 1 of 72 events cannot score 100%.

`score --json` emits per-example and per-field detail; the text output flags the
weakest fields per run, which is what tells you *why* a cheap model is cheap.

## The dataset

Six posters, 102 labeled events, deliberately uneven:

| id | poster | events | what it tests |
|----|--------|--------|---------------|
| 3 | Happy Bus | 1 | multi-day event, free admission, a real followup URL |
| 4 | Odyseja małego bohatera | 1 | `sub_slots` — a 9-item programme that must **not** become 9 events |
| 5 | Kalendarz na plaży | 72 | dense two-month grid; 4 themed Saturdays are containers with sub-slots |
| 6 | Letnie półkolonie | 2 | one poster split into two `turnus` events, price and age ranges |
| 7 | Mały Broadway | 1 | **no year printed** — year must be inferred from the reference date |
| 8 | Lato z Biblioteką | 25 | two-month calendar; venue differs per row (library vs Ptasi Park) |

Labels are generated by the builders in `labels/`, not hand-typed, because
transcription errors in ground truth are invisible and poison every number
downstream. Re-run them after editing:

```bash
bun eval/poster-eval/labels/build-labels.ts
bun eval/poster-eval/labels/build-beach-calendar.ts
```

Review them in the PipeSmith UI before trusting a sweep — they were written by a
model reading the images, and that is exactly the thing being evaluated.
