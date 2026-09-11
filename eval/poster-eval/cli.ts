#!/usr/bin/env bun
/**
 * CLI over the poster-eval core.
 *
 * This file owns argument parsing and *all* output formatting. The modules in
 * src/ own the logic and print nothing, so an MCP server can expose the same
 * operations by importing src/index.ts and skipping this file entirely.
 *
 *   bun eval/poster-eval/cli.ts <command> [flags]
 *
 * Run with no arguments for the command list.
 */

import {
	DEFAULTS,
	createClient,
	ensurePinned,
	ensurePipeline,
	ensureScenario,
	listCandidates,
	listExamples,
	listPinned,
	listRuns,
	publishRunMetrics,
	scoreRun,
	setLabel,
	unscoredFinishedRuns,
	setScenarioSchema,
	sweepModels,
	uploadPosters,
	waitForRuns,
	PipeSmithUnreachableError,
	type ModelScore,
	type SweepTarget,
} from "./src/index";

// --- tiny arg parser -------------------------------------------------------

interface Args {
	command: string;
	positional: string[];
	flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
	const [command = "help", ...rest] = argv;
	const positional: string[] = [];
	const flags: Record<string, string | boolean> = {};
	for (let i = 0; i < rest.length; i += 1) {
		const token = rest[i]!;
		if (!token.startsWith("--")) {
			positional.push(token);
			continue;
		}
		const key = token.slice(2);
		const next = rest[i + 1];
		if (next === undefined || next.startsWith("--")) {
			flags[key] = true;
		} else {
			flags[key] = next;
			i += 1;
		}
	}
	return { command, positional, flags };
}

const str = (flags: Args["flags"], key: string, fallback: string) =>
	typeof flags[key] === "string" ? (flags[key] as string) : fallback;
const num = (flags: Args["flags"], key: string, fallback: number) =>
	typeof flags[key] === "string" ? Number(flags[key]) : fallback;

const usd = (value: number) => `$${value.toFixed(6)}`;
const pct = (value: number | null) =>
	value === null ? "  n/a" : `${(value * 100).toFixed(1)}%`;

/** Fixed-width table; avoids a dependency and keeps output diffable. */
function table(headers: string[], rows: (string | number)[][]): string {
	const all = [headers, ...rows.map((r) => r.map(String))];
	const widths = headers.map((_, col) =>
		Math.max(...all.map((row) => String(row[col] ?? "").length)),
	);
	const line = (row: (string | number)[]) =>
		row.map((cell, col) => String(cell ?? "").padEnd(widths[col]!)).join("  ");
	return [line(headers), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join(
		"\n",
	);
}

// --- commands --------------------------------------------------------------

const HELP = `poster-eval — model comparison for poster -> JSON extraction

  models    [--match str] [--max-cost usdPerMTok] [--limit n] [--strict-only]
            List image-capable models from the provider catalog, cheapest first.

  pinned    List models pinned locally (only these can be used in a pipeline).

  pin <slug...>
            Pin catalog models with their cost profiles. Idempotent.

  setup     [--reference-date YYYY-MM-DD]
            Create the ENTRY->LLM->EXIT pipeline. Never touches the scenario's
            expectedOutputSchema — use set-schema for that, deliberately.

  set-schema <path-to-json>
            Replace the scenario's output schema and verify it survived the
            round trip. Must be the flat form: the backend's OutputSchema check
            rejects anyOf / const / type:"null" and then silently reads back as
            null, which looks like a broken scenario in the UI.

  upload    [--dir path]
            Create one Example per poster and attach the image. Skips existing.

  labels    Show every example and whether it has ground truth yet.

  label <exampleId> <path-to-json>
            Write ground truth from a JSON file (canonicalised on the way in).

  sweep     --models slug1,slug2 [--wait] [--timeout sec]
            Run the scenario once per model. Sequential by design.

  watch     [--interval sec]
            Score and publish every finished run that nobody has scored, on a
            loop. Leave it running and runs started from the admin UI's
            Comparisons page appear on the chart by themselves.

  score     <runId...> [--json] [--publish]
            Score finished runs and print the comparison table. --publish writes
            each score onto its Run, which is what the scenario's Compare tab
            plots — the backend measures cost, not quality.

Environment: PIPESMITH_URL (default ${DEFAULTS.scenarioName ? "https://localhost:3000" : ""}),
POSTER_EVAL_SCENARIO, POSTER_EVAL_PIPELINE, POSTER_EVAL_DIR, POSTER_EVAL_REFERENCE_DATE.`;

async function main() {
	const { command, positional, flags } = parseArgs(Bun.argv.slice(2));
	if (command === "help" || flags["help"]) {
		console.log(HELP);
		return;
	}

	const client = await createClient();
	const referenceDate = str(flags, "reference-date", DEFAULTS.referenceDate);

	/**
	 * The schema handed to the LLM step. Deliberately the OutputSchema-compatible
	 * wrapped form, NOT `toWireSchema(buildExtractionSchema(...))` - the executor
	 * drops `response_format` without a word when the step schema fails
	 * `Value.Check(OutputSchema, ...)`, which an anyOf schema always does.
	 */
	const loadStepSchema = async () =>
		JSON.parse(await Bun.file(str(flags, "schema", DEFAULTS.schemaPath)).text());

	switch (command) {
		case "models": {
			const candidates = await listCandidates(client, DEFAULTS.providerId, {
				imagesOnly: true,
				requireStructuredOutputs: flags["strict-only"] === true,
				maxPromptPerMTok: flags["max-cost"] ? num(flags, "max-cost", 0) : undefined,
				match: typeof flags["match"] === "string" ? flags["match"] : undefined,
				limit: num(flags, "limit", 40),
			});
			console.log(
				table(
					["model", "in $/Mtok", "out $/Mtok", "ctx", "strict"],
					candidates.map((c) => [
						c.id,
						c.promptPerMTok.toFixed(3),
						c.completionPerMTok.toFixed(3),
						c.contextLength,
						c.supportsStructuredOutputs ? "yes" : "no",
					]),
				),
			);
			console.log(`\n${candidates.length} image-capable models shown.`);
			return;
		}

		case "pinned": {
			const pinned = await listPinned(client);
			console.log(
				table(
					["variantId", "model", "images", "strict", "ctx"],
					pinned.map((p) => [
						p.variantId,
						p.modelName,
						p.supportsImages ? "yes" : "NO",
						p.supportsStructuredOutputs ? "yes" : "no",
						p.maxModelLen,
					]),
				),
			);
			return;
		}

		case "pin": {
			if (positional.length === 0) throw new Error("pin needs at least one model slug");
			const results = await ensurePinned(client, DEFAULTS.providerId, positional);
			console.log(
				table(
					["model", "status", "variantId", "detail"],
					results.map((r) => [r.modelId, r.status, r.variantId ?? "-", r.detail ?? ""]),
				),
			);
			return;
		}

		case "setup": {
			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const pipeline = await ensurePipeline(
				client,
				DEFAULTS.pipelineName,
				scenario.id,
				{ referenceDate, outputSchema: await loadStepSchema() },
			);
			console.log(
				`scenario  #${scenario.id} ${scenario.name} (${scenario.created ? "created" : "updated"})\n` +
					`pipeline  #${pipeline.id} ${pipeline.name} (${pipeline.created ? "created" : "updated"})\n` +
					`llm step  #${pipeline.llmStepId}\n` +
					`version   #${pipeline.versionId}\n` +
					`reference date pinned to ${referenceDate}`,
			);
			return;
		}

		case "set-schema": {
			const [path] = positional;
			if (!path) throw new Error("usage: set-schema <path-to-json>");
			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const schema = JSON.parse(await Bun.file(path).text());
			await setScenarioSchema(client, scenario.id, schema);
			console.log(`scenario #${scenario.id} schema set from ${path} (verified non-null)`);
			return;
		}

		case "upload": {
			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const dir = str(flags, "dir", DEFAULTS.posterDir);
			const results = await uploadPosters(client, scenario.id, dir);
			console.log(
				table(
					["poster", "status", "exampleId", "detail"],
					results.map((r) => [r.sourceFile, r.status, r.exampleId ?? "-", r.detail ?? ""]),
				),
			);
			return;
		}

		case "labels": {
			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const examples = await listExamples(client, scenario.id);
			console.log(
				table(
					["exampleId", "poster", "files", "labeled", "events"],
					examples.map((e) => [
						e.id,
						e.sourceFile,
						e.fileCount,
						e.labeled ? "yes" : "NO",
						e.eventCount ?? "-",
					]),
				),
			);
			const missing = examples.filter((e) => !e.labeled).length;
			console.log(`\n${examples.length - missing}/${examples.length} labeled.`);
			return;
		}

		case "label": {
			const [exampleId, path] = positional;
			if (!exampleId || !path) throw new Error("usage: label <exampleId> <path-to-json>");
			const extraction = JSON.parse(await Bun.file(path).text());
			await setLabel(client, Number(exampleId), extraction);
			console.log(`example #${exampleId} labeled from ${path}`);
			return;
		}

		case "watch": {
			/**
			 * Keep the chart fed.
			 *
			 * The admin UI can start a run against any model, but the point only
			 * appears once something scores it — and scoring means expanding
			 * recurrence rules and comparing against labels this tool owns, which
			 * the platform deliberately knows nothing about. Leave this running in
			 * a terminal and every finished run gets scored within a tick.
			 */
			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const interval = num(flags, "interval", 5) * 1000;
			console.log(
				`watching scenario #${scenario.id} (${scenario.name}) every ` +
					`${interval / 1000}s — Ctrl-C to stop`,
			);

			/**
			 * Runs already handled this session.
			 *
			 * Needed because a run with nothing parsed stays unscored by design —
			 * without this it would come back on every tick forever, and the
			 * watcher would spend its life re-scoring the same dead runs.
			 */
			const handled = new Set<number>();

			for (;;) {
				try {
					const pending = unscoredFinishedRuns(
						await listRuns(client, scenario.id),
					).filter((run) => !handled.has(run.runId));
					for (const run of pending) {
						handled.add(run.runId);
						const score = await scoreRun(client, run.runId, scenario.id);
						const outcome = await publishRunMetrics(client, run.runId, score);
						const label = run.modelName ?? `run #${run.runId}`;
						console.log(
							outcome === "published"
								? `${new Date().toISOString().slice(11, 19)}  ${label}: ` +
										`accuracy ${pct(score.accuracy)}, ${usd(score.costPerPosterUsd)}/example ` +
										`(run #${run.runId})`
								: `${new Date().toISOString().slice(11, 19)}  ${label}: ` +
										`nothing parsed, left unscored (run #${run.runId})`,
						);
					}
				} catch (error) {
					// A watcher that dies on one bad poll is worse than a noisy one.
					console.error(
						`  poll failed: ${error instanceof Error ? error.message : String(error)}`,
					);
				}
				await Bun.sleep(interval);
			}
		}

		case "sweep": {
			const slugs = str(flags, "models", "")
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
			if (slugs.length === 0) throw new Error("sweep needs --models slug1,slug2");

			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const pipeline = await ensurePipeline(client, DEFAULTS.pipelineName, scenario.id, {
				referenceDate,
				outputSchema: await loadStepSchema(),
			});

			const pinned = await listPinned(client);
			const byName = new Map(pinned.map((p) => [p.modelName, p]));
			const targets: SweepTarget[] = [];
			for (const slug of slugs) {
				const variant = byName.get(slug);
				if (!variant) throw new Error(`${slug} is not pinned — run: pin ${slug}`);
				if (!variant.supportsImages) throw new Error(`${slug} cannot accept images`);
				targets.push({
					variantId: variant.variantId,
					modelId: variant.modelId,
					modelName: slug,
					schemaType: variant.supportsStructuredOutputs
						? "node-output-schema"
						: "json-object",
				});
			}

			const runs = await sweepModels(client, {
				pipelineId: pipeline.id,
				scenarioId: scenario.id,
				targets,
			});
			console.log(
				table(
					["model", "status", "runId", "versionId", "detail"],
					runs.map((r) => [
						r.modelName,
						r.status,
						r.runId ?? "-",
						r.versionId ?? "-",
						r.detail ?? "",
					]),
				),
			);

			const runIds = runs.flatMap((r) => (r.runId ? [r.runId] : []));
			if (flags["wait"] && runIds.length > 0) {
				console.log("\nwaiting for completion...");
				await waitForRuns(client, runIds, {
					timeoutMs: num(flags, "timeout", 1800) * 1000,
					onPoll: (stats) =>
						console.log(
							`  ${stats
								.map((s) => `#${s.runId} ${s.status} ${s.completedSteps}/${s.totalSteps}`)
								.join("  |  ")}`,
						),
				});
				console.log(`\nscore with:  bun eval/poster-eval/cli.ts score ${runIds.join(" ")}`);
			}
			return;
		}

		case "score": {
			if (positional.length === 0) throw new Error("score needs at least one runId");
			const scenario = await ensureScenario(client, DEFAULTS.scenarioName);
			const scores: ModelScore[] = [];
			for (const runId of positional) {
				const score = await scoreRun(client, Number(runId), scenario.id);
				// Written back onto the run so the Compare tab can plot it: the
				// backend bills the run but cannot judge it. A run where nothing
				// parsed has its score cleared instead — see publishRunMetrics.
				if (flags["publish"]) {
					const outcome = await publishRunMetrics(client, score.runId, score);
					console.log(
						outcome === "published"
							? `run ${score.runId}: metrics published`
							: `run ${score.runId}: nothing parsed, score cleared (not measured)`,
					);
				}
				scores.push(score);
			}
			if (flags["publish"]) console.log("");
			if (flags["json"]) {
				console.log(JSON.stringify(scores, null, 2));
				return;
			}
			scores.sort((a, b) => (b.accuracy ?? b.completeness) - (a.accuracy ?? a.completeness));
			console.log(
				table(
					[
						"runId",
						"status",
						"ok",
						"complete",
						"accuracy",
						"evt err",
						// Events written vs events after `repeat` is expanded. Not a
						// quality column: scoring compares the expanded form, so this
						// only says how much output the model saved by compressing.
						"emit/evt",
						"cost",
						"$/poster",
					],
					scores.map((s) => [
						s.runId,
						s.status,
						`${s.parsedOk}/${s.examples}`,
						pct(s.completeness),
						pct(s.accuracy),
						s.eventCountError === null ? "n/a" : s.eventCountError.toFixed(2),
						`${s.emittedEvents}/${s.expandedEvents}`,
						usd(s.costUsd),
						usd(s.costPerPosterUsd),
					]),
				),
			);
			for (const score of scores) {
				const weak = Object.entries(score.fieldAccuracy)
					.filter(([, value]) => value < 0.8)
					.sort((a, b) => a[1] - b[1])
					.slice(0, 6);
				if (weak.length > 0) {
					console.log(
						`\nrun #${score.runId} weakest fields: ` +
							weak.map(([field, value]) => `${field} ${pct(value)}`).join(", "),
					);
				}
			}
			return;
		}

		default:
			console.log(HELP);
			process.exitCode = 1;
	}
}

main().catch((error) => {
	if (error instanceof PipeSmithUnreachableError) {
		console.error(error.message);
	} else {
		console.error(error instanceof Error ? error.message : String(error));
	}
	process.exitCode = 1;
});
