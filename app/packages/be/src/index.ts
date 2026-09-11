import { Elysia } from "elysia";
import "./tracing";
import { evaluationExamples } from "./modules/examples";
import { file } from "bun";
import { cors } from "@elysiajs/cors";
import { provider } from "./modules/inference/providers";
import { key } from "./modules/inference/keys";
import { files, uploads } from "./modules/files";
import { model } from "./modules/inference/models";
import { evaluationScenarios } from "./modules/scenarios";
import { info } from "./modules/info";
import { pipelines } from "./modules/pipelines";
import { experiments } from "./modules/experiments";
import { evaluations } from "./modules/evaluations";
import { recoverInterruptedEvaluations } from "./modules/evaluations/service";
import { setWSServer } from "./ws/notifier";
import { errorHandler } from "./error-handling";
import { addIdToResponse } from "./helpers";

(BigInt.prototype as any).toJSON = function () {
	return this.toString();
};

await recoverInterruptedEvaluations();

const app = new Elysia({
	websocket: {
		idleTimeout: 60,
		maxPayloadLength: 1 << 20,
	},
	serve: {
		tls: {
			cert: file("./certs/cert.pem"),
			key: file("./certs/key.pem"),
		},
	},
})
	.onAfterHandle(({ set, request }) => {
		addIdToResponse(request, set);
	})
	.onError(({ error, code, request, set }) => {
		addIdToResponse(request, set);
		return errorHandler(error, code, set);
	})
	.use(cors())
	.use(uploads)
	.get("/", `"Hello World9aaa7"`)
	.use(evaluationExamples)
	.use(evaluationScenarios)
	.use(provider)
	.use(key)
	.use(files)
	.use(model)
	.use(pipelines)
	.use(experiments)
	.use(evaluations)
	.use(info)
	.listen(3000);

// Initialize global WebSocket publisher with Bun server
setWSServer(app.server);

console.log(
	`🦊 Elysia is running at port 3000 (started at ${new Date().toISOString()})`,
);

export type App = typeof app;
