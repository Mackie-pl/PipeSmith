import { prisma } from "@be/db/db";

/**
 * This is batch updater for both:
 * - actionable step updates for tracking progress
 * - exit step/example updates for tracking validation status after run
 */

interface UpdateEvent {
	completedExamples?: number;
	failedExamples?: number;
	errorTypes?: string[];

	startedSteps?: number;
	completedSteps?: number;
	failedSteps?: number;
	cancelledSteps?: number;
}

interface PendingRunUpdate {
	completedExamples: number;
	failedExamples: number;
	errorCounts: Record<string, number>;
	lastUpdate: number;

	startedSteps: number;
	completedSteps: number;
	failedSteps: number;
	cancelledSteps: number;
}

const FLUSH_INTERVAL_MS = 2000; // flush every 2s
// const MAX_BUFFER_SIZE = 50; // or when 50 updates queued

const buffer = new Map<number, PendingRunUpdate>();
const flushing = new Map<number, boolean>();
const timers = new Map<number, NodeJS.Timeout>();

/**
 * Add update to buffer and schedule flush if needed.
 */
export function queueRunUpdate(runId: number, update: UpdateEvent) {
	const existing = buffer.get(runId) ?? {
		completedExamples: 0,
		failedExamples: 0,
		errorCounts: {},
		lastUpdate: Date.now(),

		startedSteps: 0,
		completedSteps: 0,
		failedSteps: 0,
		cancelledSteps: 0,
	};

	if (update.completedExamples)
		existing.completedExamples += update.completedExamples;
	if (update.failedExamples) existing.failedExamples += update.failedExamples;
	if (update.startedSteps) existing.startedSteps += update.startedSteps;
	if (update.completedSteps) existing.completedSteps += update.completedSteps;
	if (update.failedSteps) existing.failedSteps += update.failedSteps;
	if (update.cancelledSteps) existing.cancelledSteps += update.cancelledSteps;
	if (update.errorTypes) {
		for (const errorType of update.errorTypes) {
			existing.errorCounts[errorType] =
				(existing.errorCounts[errorType] ?? 0) + 1;
		}
	}

	existing.lastUpdate = Date.now();
	buffer.set(runId, existing);

	// Trigger flush if needed
	const isFlushing = flushing.get(runId) ?? false;
	if (!isFlushing) {
		void flushBuffer(runId);
	} else {
		// Schedule regular flush
		scheduleFlush(runId);
	}
}

function scheduleFlush(runId: number) {
	if (timers.has(runId)) return;
	timers.set(
		runId,
		setTimeout(() => {
			timers.delete(runId);
			void flushBuffer(runId);
		}, FLUSH_INTERVAL_MS),
	);
}

// TODO when re-entering the page, calculations might be stale & WS incomplete
/**
 * Flush all buffered updates to Postgres atomically.
 */
async function flushBuffer(runId: number) {
	flushing.set(runId, true);

	const data = buffer.get(runId);
	if (!data) return;
	const {
		completedExamples,
		failedExamples,
		errorCounts,
		startedSteps,
		completedSteps,
		failedSteps,
		cancelledSteps,
	} = data;
	buffer.delete(runId);
	try {
		// Build a single JSONB update that chains all error count increments
		let jsonPart = "";
		if (Object.keys(errorCounts).length > 0) {
			// Start with the current validationErrorCounts or empty object
			let jsonbExpression =
				"COALESCE(\"validationErrorCounts\", '{}'::jsonb)";

			// Chain jsonb_set calls for each error type
			for (const [key, value] of Object.entries(errorCounts)) {
				jsonbExpression = `jsonb_set(
					${jsonbExpression},
					ARRAY['${key}'],
					to_jsonb(COALESCE((${jsonbExpression}->>'${key}')::int, 0) + ${value}),
					true
				)`;
			}

			jsonPart = `, "validationErrorCounts" = ${jsonbExpression}`;
		}

		await prisma.$executeRawUnsafe(`
        UPDATE "Run"
        SET 
          "succeededExamples" = "succeededExamples" + ${completedExamples},
          "failedExamples" = "failedExamples" + ${failedExamples},
		  "finishedExamples" = "finishedExamples" + ${completedExamples + failedExamples},
		  "startedSteps" = "startedSteps" + ${startedSteps},
		  "completedSteps" = "completedSteps" + ${completedSteps},
		  "failedSteps" = "failedSteps" + ${failedSteps},
		  "cancelledSteps" = "cancelledSteps" + ${cancelledSteps}
          ${jsonPart}
        WHERE "id" = ${runId};
      `);
	} catch (err) {
		console.error("Error flushing run stats:", err);
	}

	flushing.set(runId, false);
}

export function clearRunUpdate(runId: number) {
	void flushBuffer(runId);
	buffer.delete(runId);
	flushing.delete(runId);
	timers.delete(runId);
}
