# PipeSmith MCP server

Operate PipeSmith from an MCP-compatible AI agent. This Bun stdio server calls
the existing backend API, so scenarios, examples, pipelines and experiments
appear in the web UI. It does not start the backend or connect directly to the
database. Apply the backend migrations when upgrading, including the scenario
evaluation migration (`bunx prisma migrate deploy` from `app/packages/be`).

## Setup

**Choose a local command / stdio connection in your AI app.**
`https://localhost:3000` is the backend REST API, not an MCP server URL.
It belongs in `PIPESMITH_URL` below. `dev-local.ps1` starts the backend;
your AI app separately launches the MCP adapter using the command and arguments.
The adapter currently has no HTTP MCP endpoint. If your app only accepts a
server URL, it needs an HTTP MCP transport, which this entrypoint does not provide.

Start the normal PipeSmith backend and database, then install dependencies from
the repository's `app` directory:

```sh
cd app
bun install
```

Add this server to your MCP client's configuration. Replace the absolute path
with your checkout location; forward slashes also work on Windows. If `bun` is
not on your MCP client's PATH, use the absolute path to `bun.exe` instead.

```json
{
  "mcpServers": {
    "pipesmith": {
      "command": "bun",
      "args": ["run", "C:/path/to/pipesmith/app/packages/mcp/src/index.ts"],
      "env": {
        "PIPESMITH_URL": "https://localhost:3000"
      }
    }
  }
}
```

An editable copy is in [mcp-config.example.json](mcp-config.example.json).
The absolute entrypoint works independently of the client's working directory.
The backend's local `certs/ca.pem` is found relative to the checkout and used
for verified TLS. Provider keys stay configured in PipeSmith; the MCP server
redacts credentials from API responses.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PIPESMITH_URL` | `https://localhost:3000` | Running backend API URL |
| `PIPESMITH_CA_PATH` | `<repo>/certs/ca.pem` if present | Custom PEM CA for HTTPS; otherwise system trust is used |
| `PIPESMITH_TIMEOUT_MS` | `30000` | Per-request timeout, 1–120000 ms |

For an HTTP development backend, set its `http://...` URL; no CA is read.
The transport is the official [MCP TypeScript SDK's stdio transport](https://ts.sdk.modelcontextprotocol.io/server).
An MCP client launches this process and owns stdin/stdout. Running `bun run mcp`
from `app` manually waits for protocol messages; it does not open a web server.
Diagnostics go to stderr. The adapter is intended for a trusted local MCP client
and the existing trusted PipeSmith deployment; it does not add API authentication.

## Agent workflow

Example content supports JSON objects with nested objects and arrays. Pass structured
data directly in `inputData` when adding or updating an example:

```json
{
  "scenarioId": 1,
  "inputData": {
    "city": "Dopiewo",
    "results": [{"title": "Gminna Biblioteka Publiczna i Centrum Kultury"}]
  }
}
```

Use the **JSON** content option in the example editor to edit these fields.
Plain strings and `inputFilePath` still become text; JSON file imports preserve
objects in the mapped input field. Place a list inside a named field such as
`results`. Pipeline prompts can reference `{{city}}` and `{{results}}`.

The server advertises a `pipesmith://guide` resource and these tools:

| Purpose | Tools |
| --- | --- |
| Scenarios and schema | `list_scenarios`, `get_scenario`, `create_scenario`, `set_scenario_schema` |
| Dataset | `add_example`, `add_examples_from_file`, `update_example`, `list_examples` |
| Models and pipelines | `list_providers`, `search_provider_models`, `pin_model`, `list_models`, `list_pipelines`, `get_pipeline`, `create_simple_pipeline`, `create_model_sweep` |
| Experiments | `list_experiments`, `create_experiment`, `estimate_experiment_cost`, `run_experiment` |
| Run monitoring | `list_experiment_runs`, `get_run_status`, `get_run_results`, `get_run_details`, `cancel_run` |
| Comparison and scoring | `compare_runs`, `set_run_metrics` |
| Evaluation definitions | `get_scenario_evaluation`, `set_scenario_evaluation`, `preview_evaluation` |
| Grading and review | `evaluate_run`, `list_run_evaluations`, `get_evaluation_results`, `submit_evaluation_review`, `publish_evaluation` |

For example, ask the agent:

> Create a person-name extraction scenario, define an output schema with a
> required string field named `name`, add "My name is Ada" with the expected
> output `{"name":"Ada"}`, and build a simple pipeline using a configured model.
> Create an experiment, run it, and report its outputs and validation results.

The corresponding tool calls are:

1. `list_models({})` — choose a matching model and variant from the response.
2. `create_scenario({"name":"Person extraction"})` — keep its `id`.
3. `set_scenario_schema({"scenarioId":1,"schema":{"type":"object","properties":{"name":{"type":"string"}},"required":["name"],"additionalProperties":false}})`.
4. `add_example({"scenarioId":1,"inputData":{"text":"My name is Ada"},"expectedOutput":{"name":"Ada"}})`.
5. `create_simple_pipeline({"name":"Person extractor","scenarioId":1,"modelId":5,"modelVariantId":6})` — keep `pipelineId` and `pipelineVersionId`.
6. `create_experiment({"name":"Baseline","scenarioId":1,"pipelineId":3,"pipelineVersionId":7})` — keep `experiment.id`.
7. `run_experiment({"experimentId":8})` — keep `runId`.
8. Poll `get_run_status({"runId":9})` until `COMPLETED`, `FAILED` or `CANCELED`, then call `get_run_results({"runId":9})`.

All IDs above are illustrative: always use IDs returned by your own calls.
`estimate_experiment_cost` is optional and does not enforce a spending limit.
Running invokes the configured provider and can incur charges.

`add_example` accepts text or an input object, or `inputFilePath` pointing to a local
UTF-8 text file (stored under `text`). Use exactly one input source. It returns
`exampleId` without echoing input data. HTTP(S) `fileURLs` remain remote image/PDF
attachments. Paths refer to the machine running this stdio server.

For large datasets, call:

```json
{"scenarioId":1,"filePath":"C:/datasets/examples.jsonl","format":"jsonl","mapping":{"inputData":"source","expectedOutput":"answer"}}
```

`add_examples_from_file` accepts CSV, JSON or JSONL (up to 20 MiB and 1,000 rows).
The file extension selects the format unless `format` is supplied. JSON arrays at
the root or inside wrapper objects are detected, along with common fields such as
`input`/`output` and `inputData`/`expectedOutput`. Nested objects and arrays are preserved.
Legacy `mapping` names are literal top-level fields; `fileURLs` is read when present.
Use `options` for nested JSON Pointers or CSV settings:

```json
{"scenarioId":1,"filePath":"C:/datasets/dataset.json","options":{"recordsPath":"/data/examples","inputPath":"/input","outputPath":"/output"}}
```

For a root array, `recordsPath` is `""`. `inputPath: ""` selects the whole record;
`outputPath: null` omits ground truth. `outputType` accepts `auto` (default), `JSON`,
`STRING`, or `ENUM`. CSV defaults to a header and columns 0/1 for input/output;
set `firstRowAsHeader`, `separator`, `inputColumn`, or `outputColumn` (`-1` skips output)
inside `options` to adjust them. Select `outputType: "JSON"` to parse JSON in a CSV output cell.

The browser's **Scenario → Examples → Import** dialog accepts CSV/JSON files or
pasted data, prefills JSON mapping controls, and shows the first three mapped examples.
All rows and expected outputs are validated before the atomic backend
import. The response contains the count and `exampleIds`. Invalid rows identify
their row number without echoing dataset contents. `update_example` preserves omitted
fields; `expectedOutput:null` clears ground truth. Invalid new ground truth is rejected.

`run_experiment` returns a compact `runId` and message. `get_run_results` supports
`page`, `pageSize` and `exampleIds`, returning output, cost and duration per example.
Inputs and raw prompts are excluded unless `includeInput` or `includeLlmRequest` is
true. `get_run_details` provides explicit raw debugging for specified `exampleIds`.
Costs use **nanoUSD**, with 1 USD = 1,000,000,000 nanoUSD; durations use milliseconds.
Status sums persisted LLM step charges, including in-progress or canceled runs.
`executionFailedExamples`, `groundTruthMismatchExamples` and
`outputValidationFailedExamples` are separate facts, not accuracy scores.

`list_providers`, `search_provider_models` and `pin_model` discover and pin models
using backend catalog metadata and pricing. Existing pins are reused; unknown or
variable catalog pricing is rejected instead of silently reported as free.
Models without strict structured output support should use
`schemaType: "json-object"` when creating the pipeline.

`create_model_sweep` takes `name`, `scenarioId`, `models: [{modelId, modelVariantId}]`
and the same prompt settings as `create_simple_pipeline`. It creates one pipeline,
a saved version and an experiment per model; it does not start paid runs. Partial
failures return persisted IDs for recovery. Start the returned experiments, then
use `compare_runs({scenarioId})`. The returned `/comparisons/<scenarioId>` path
shows all runs and their outputs even before scoring. Use `set_run_metrics` with
`runId`, numeric `metrics`, and `scorer` to publish quality measurements to the chart.
Scoring replaces the metrics payload; changing ground truth does not rescore old runs.

## Scenario rubrics

The UI's **Scenario → Evaluation** tab and the MCP tools use the same grading
service. New scenarios default to binary exact-match correctness. Add weighted
criteria for normalized text, numeric tolerance, unordered arrays, LLM judgments,
or human review. Each rubric defines score levels and their meaning. Scores are
normalized to 0–1 before weighting; missing grades remain unscored. Required
criteria gate the pass verdict, alongside the optional overall pass threshold.

1. Read `get_scenario_evaluation({scenarioId})`. Edit its `definition`, preserving
   stable criterion IDs, then call `set_scenario_evaluation` with `scenarioId`,
   `definition`, and the returned `revisionId` as `baseRevisionId`. A stale revision
   returns a conflict; read again before reconciling the edits.
2. Try `preview_evaluation` with the definition, `input`, `output`,
   `hasReference`, and (when available) `expectedOutput`. Explicit `false`, `0`,
   and `null` are valid preview values. LLM criteria require a saved judge model
   variant; both preview and evaluation invoke that model and may incur charges.
3. After a run finishes, call `evaluate_run({runId})`, optionally specifying an
   earlier `revisionId` (0 selects the exact-match default). This grades saved
   outputs without rerunning the pipeline and returns an `evaluationId` promptly.
4. Poll `get_evaluation_results({evaluationId})` until its status leaves `RUNNING`.
   Results include per-criterion scores, explanations, coverage, and judge costs
   in nanoUSD strings. Use `page`/`pageSize`, and `includeSamples:true` when input,
   output, and reference snapshots are needed. `list_run_evaluations` lists history.
5. For human criteria, call `submit_evaluation_review` with `evaluationId`,
   `reviewer`, and `grades:[{exampleId,criterionId,score,explanation}]`. Scores must
   match configured levels. The response identifies a new evaluation; the source
   remains unchanged. Partial reviews can be continued from the new evaluation.
6. Explicitly call `publish_evaluation({evaluationId})` to replace the run's chart
   metrics with quality, coverage, pass rate, and criterion scores. The comparison
   includes the definition revision and supports filtering by evaluation settings.

Evaluations snapshot definitions, samples, judge configuration, and results. New
runs capture their dataset when execution starts; older runs without that snapshot
use current references and are clearly labeled. Editing examples or rubrics never
silently rewrites past scores. The judge currently receives text/JSON, excluding
image and PDF attachments. Interrupted grading is marked failed after a backend
restart; start a new evaluation to retry. See the
[evaluation implementation notes](../be/src/modules/evaluations/README.md).

## Schema and execution behavior

PipeSmith uses its own output schema dialect. The server validates it before
saving. Use a single `type` from `object`, `array`, `string`, `number`, `integer`,
or `boolean`; arrays require `items`. Use `nullable: true` for nulls and `min`/`max`
for numeric bounds. Objects support `properties`, `required`, and boolean
`additionalProperties`. Standard JSON Schema constructs such as `$ref`, `anyOf`,
type arrays, and `minimum`/`maximum` are rejected rather than silently weakened.
The full supported dialect is in `pipesmith://guide`.

The simple pipeline is `ENTRY -> LLM -> EXIT`. It saves valid entry/exit output
schemas and a version containing the selected model, prompts, schema and graph.
The default prompt includes `{{input}}`; `{{text}}` reads `inputData.text`.
The default temperature is 0 and output token cap is 4096; both are configurable.

An experiment pins the pipeline version, but its scenario dataset remains live:
each run processes **all current examples**. The backend does not apply example
selectors or parameter overrides, so this adapter does not expose them. Changing
a scenario schema does not update existing pipeline snapshots; create a new
pipeline for the new schema. Execution and validation statistics are separate
from dataset-specific quality scores.

Creation calls are not idempotent. After an ambiguous timeout, list existing
records/runs before retrying. Pipeline creation spans multiple API requests; if
configuration fails, the error includes the created pipeline ID for inspection.
The adapter does not automatically delete partially created data.

## Verification

The contract tests import the backend's generated validators. Generate them once
as part of backend setup (this does not connect to the database):

```sh
cd app/packages/be
bunx prisma generate
```

Then from `app`:

```sh
bun run typecheck:mcp
bun run test:mcp
```

The tests use a real stdio MCP client/server connection and a local HTTP fixture
to exercise the complete workflow, input validation, model/version checks,
credential redaction, and errors. Generated request payloads are also checked
against the backend's actual validators. They do not need PostgreSQL or call a
paid LLM. Running the MCP server itself does not require generated Prisma code.

To check existing runs through MCP without creating records or making provider
calls, set `PIPESMITH_TEST_SCENARIO_ID` to a scenario with saved runs and execute
`bun test packages/mcp/tests/live-read.test.ts` from `app`. This compares status,
result and comparison costs and checks that default results omit raw inputs/prompts.
