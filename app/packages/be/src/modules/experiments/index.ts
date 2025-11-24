import { Elysia, t } from "elysia";
import * as ExperimentsService from "./service";
import { ExperimentInputCreate } from "@prismabox/Experiment";
import { publishWS } from "../../ws/notifier";
import { getRunCostEstimateForBatch } from "./cost-calculator";

export const experiments = new Elysia({
	prefix: "/experiments",
})
	.ws("/ws/broadcast", {
		open(ws) {
			try {
				ws.subscribe("broadcast");
				console.log(`WebSocket connection opened: ${ws.id}`);
				//log number of clients connected
				console.log(
					`Clients connected: ${experiments.server?.pendingWebSockets}`,
				);
				publishWS({ type: "ping", time: Date.now() });
			} catch (error) {
				console.error("WebSocket connection error:", error);
			}
		},
		message(ws, message) {
			try {
				if (typeof message === "string") ws.send(message);
			} catch (err) {
				console.error("WebSocket message error:", err);
			}
		},
		close(ws) {
			ws.unsubscribe("broadcast"); // Unsubscribe from the channel
			console.log(`WebSocket connection closed: ${ws.id}`);
		},
	})
	.get("/", async () => {
		const response = await ExperimentsService.getItems();
		return response;
	})
	.get("/with-runs", async () => {
		const response = await ExperimentsService.getItemsWithRuns();
		return response;
	})
	.get("/with-last-run", async () => {
		const response = await ExperimentsService.getItemsWithRuns(
			"lastRunAt",
			"desc",
			1,
		);
		return response;
	})
	.get(
		"/run-cost",
		async ({ query }) => {
			const response = await getRunCostEstimateForBatch(
				query.pipelineVersionId,
				query.scenarioId,
				query.experimentId,
			);
			return response;
		},
		{
			query: t.Object({
				pipelineVersionId: t.Numeric(),
				scenarioId: t.Numeric(),
				experimentId: t.Optional(t.Numeric()),
			}),
		},
	)
	.get(
		"/:id",
		async ({ params }) => {
			const response = await ExperimentsService.getItem(
				parseInt(params.id.toString()),
			);
			return response;
		},
		{
			params: t.Object({ id: t.Numeric() }),
		},
	)
	.get(
		"/:id/runs",
		async ({ params }) => {
			const response = await ExperimentsService.getRuns(
				parseInt(params.id.toString()),
			);
			return response;
		},
		{
			params: t.Object({ id: t.Numeric() }),
		},
	)
	.get(
		"/:id/stats",
		async ({ params }) => {
			const response = await ExperimentsService.getExecutionStats(
				parseInt(params.id.toString()),
			);
			return response;
		},
		{
			params: t.Object({ id: t.Numeric() }),
		},
	)
	.post(
		"/",
		async ({ body }) => {
			const response = await ExperimentsService.addItem(body);
			return {
				experiment: response.item,
			};
		},
		{
			body: ExperimentInputCreate,
		},
	)
	.post(
		"/:id/run",
		async ({ params }) => {
			const response = await ExperimentsService.startExecution(
				parseInt(params.id.toString()),
			);
			return response;
		},
		{
			params: t.Object({ id: t.Numeric() }),
		},
	)
	.post(
		"/create-and-run",
		async ({ body }) => {
			const experiment = await ExperimentsService.addItem(body);
			const runResponse = await ExperimentsService.startExecution(
				experiment.item.id,
			);
			return {
				experiment: experiment.item,
				run: runResponse,
			};
		},
		{
			body: ExperimentInputCreate,
		},
	)
	.post(
		"/:id/run-with-new-pipeline-version",
		async ({ params, body }) => {
			const newExperiment =
				await ExperimentsService.createWithNewPipelineVersion(
					parseInt(params.id.toString()),
					body,
				);
			if (body.start)
				await ExperimentsService.startExecution(newExperiment.data.id);
			return newExperiment;
		},
		{
			params: t.Object({
				id: t.Numeric(),
			}),
			body: t.Object({
				start: t.Boolean(),
				name: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/runs/:runId/cancel",
		async ({ params }) => {
			const response = await ExperimentsService.cancelExecution(
				parseInt(params.runId.toString()),
			);
			return response;
		},
		{
			params: t.Object({ runId: t.Numeric() }),
		},
	)
	.delete(
		"/runs/:runId",
		async ({ params }) => {
			const response = await ExperimentsService.deleteRun(
				parseInt(params.runId.toString()),
			);
			return response;
		},
		{
			params: t.Object({ runId: t.Numeric() }),
		},
	)
	.delete(
		"/runs/all/:experimentId",
		async ({ params }) => {
			const response = await ExperimentsService.deleteAllRuns(
				parseInt(params.experimentId.toString()),
			);
			return response;
		},
		{
			params: t.Object({ experimentId: t.Numeric() }),
		},
	)
	.get(
		"/runs/:runId/status",
		async ({ params }) => {
			const response = await ExperimentsService.getRunStatus(
				parseInt(params.runId.toString()),
			);
			return response;
		},
		{
			params: t.Object({ runId: t.Numeric() }),
		},
	)
	.get(
		"/runs/:runId/details",
		async ({ params, query }) => {
			const response = await ExperimentsService.getRunDetails(
				parseInt(params.runId.toString()),
				query.selectedExamples?.split(",").map((id) => parseInt(id)),
			);
			return response;
		},
		{
			params: t.Object({ runId: t.Numeric() }),
			query: t.Object({
				selectedExamples: t.Optional(t.String()),
			}),
			// response: ExperimentsModel.RunDetails,
		},
	)
	.delete(
		"/:id",
		async ({ params }) => {
			const response = await ExperimentsService.deleteItem(
				parseInt(params.id.toString()),
			);
			return response;
		},
		{
			params: t.Object({ id: t.Numeric() }),
		},
	);
export type Experiments = typeof experiments;
