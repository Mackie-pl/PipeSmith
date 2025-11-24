import Elysia from "elysia";
import { ValidateError } from "../modules/experiments/execution/types/error.types";
import { HandlerType } from "@prisma/index";

export interface WSRunEvent {
	type:
		| "run:created"
		| "run:running"
		| "run:completed"
		| "run:failed"
		| "run:canceled";
	runId: number;
	experimentId?: number;
	totalSteps?: number;
	error?: string;
	time?: number;
}

export interface WSStepEvent {
	type: "step:running" | "step:completed" | "step:failed";
	runId: number;
	runStepId: number;
	stepId: number;
	exampleId: number;
	metrics?: {
		duration?: number;
		tokens?: { prompt?: number; completion?: number; total?: number };
		costNano?: string;
	};
	errors?: ValidateError[];
	time?: number;
	handlerType?: HandlerType;
}

export type WSEvent = WSRunEvent | WSStepEvent | { type: "ping"; time: number };

let server: Elysia["server"] | undefined;

export function setWSServer(s: Elysia["server"]) {
	server = s;
}

export function publishWS(event: WSEvent, channel = "broadcast") {
	try {
		if (!server) {
			if (process.env.NODE_ENV !== "production")
				console.warn("WS publish skipped: server not initialized yet");
			return;
		}

		event.time ??= Date.now();
		const payload = JSON.stringify(event);
		// Bun's server exposes publish(topic, data) for WebSocket channels
		server.publish(channel, payload);
	} catch (err) {
		console.error("WS publish error:", err);
	}
}
