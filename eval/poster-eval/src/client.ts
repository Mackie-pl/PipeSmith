/**
 * HTTP client for the local PipeSmith backend.
 *
 * Deliberately dependency-free: this module is the one an MCP server would
 * import unchanged, and every dependency it takes on becomes a dependency of
 * that server too. Plain `fetch` + Bun's inline-CA support is enough.
 *
 * The backend serves HTTPS with a self-signed cert. Rather than requiring
 * NODE_EXTRA_CA_CERTS (which must be set before process start, so a library
 * cannot apply it to itself), the CA is read from disk and passed per-request
 * via Bun's `tls` option. That keeps the tool self-contained: no env vars, no
 * hosts-file entry, no admin rights.
 *
 * Note the base URL is `localhost`, not `pipesmith.localhost`. The cert's SAN
 * covers both, and `pipesmith.localhost` only resolves once scripts/init.sh has
 * written the hosts entry - which is not true on a fresh clone.
 */

import { resolve } from "node:path";

/** `<repo>/eval/poster-eval/src` -> `<repo>` */
export const REPO_ROOT = resolve(import.meta.dir, "..", "..", "..");

export const DEFAULT_BASE_URL = "https://localhost:3000";
export const DEFAULT_CA_PATH = resolve(REPO_ROOT, "certs", "ca.pem");

export interface ClientOptions {
	/** Override for a non-default port or a remote deployment. */
	baseUrl?: string;
	/** Set to null to skip the custom CA entirely (e.g. plain-HTTP backend). */
	caPath?: string | null;
	/** Per-request timeout. Sweeps run long; individual calls should not. */
	timeoutMs?: number;
}

/**
 * Carries the request context along with the failure. Errors that only say
 * "500" cost a round trip to diagnose; these say which call failed and what
 * the backend replied.
 */
export class PipeSmithError extends Error {
	constructor(
		readonly status: number,
		readonly method: string,
		readonly path: string,
		readonly body: string,
	) {
		super(`${method} ${path} -> ${status}: ${truncate(body, 500)}`);
		this.name = "PipeSmithError";
	}
}

/** Connection-level failure, kept distinct so callers can tell "backend is down"
 *  from "backend said no". */
export class PipeSmithUnreachableError extends Error {
	constructor(
		readonly baseUrl: string,
		cause: unknown,
	) {
		super(
			`Cannot reach PipeSmith at ${baseUrl} - is the backend running? ` +
				`(start it with scripts\\dev-local.ps1). Cause: ${
					cause instanceof Error ? cause.message : String(cause)
				}`,
		);
		this.name = "PipeSmithUnreachableError";
	}
}

const truncate = (s: string, n: number) =>
	s.length <= n ? s : `${s.slice(0, n)}...`;

/**
 * `GET /providers` and `GET /models` return `Provider.apiKey` in plaintext,
 * unauthenticated - so a live OpenRouter key rides along on responses this tool
 * never needed it for. Redacting centrally (rather than at each call site)
 * means no future code path can leak it into a log, a transcript, or an MCP
 * tool result by forgetting to strip it.
 *
 * This is a band-aid over a backend issue; the field should not be serialised
 * in the first place.
 */
const SECRET_KEYS = new Set(["apiKey", "encryptedKey"]);

export function redactSecrets<T>(value: T): T {
	if (Array.isArray(value)) return value.map(redactSecrets) as T;
	if (value === null || typeof value !== "object") return value;
	const out: Record<string, unknown> = {};
	for (const [key, inner] of Object.entries(value)) {
		out[key] =
			SECRET_KEYS.has(key) && typeof inner === "string" && inner.length > 0
				? "[redacted]"
				: redactSecrets(inner);
	}
	return out as T;
}

export interface Client {
	get<T = unknown>(path: string): Promise<T>;
	post<T = unknown>(path: string, body?: unknown): Promise<T>;
	put<T = unknown>(path: string, body?: unknown): Promise<T>;
	del<T = unknown>(path: string): Promise<T>;
	/** Multipart upload - used for attaching poster files to an Example. */
	postForm<T = unknown>(path: string, form: FormData): Promise<T>;
	readonly baseUrl: string;
}

export async function createClient(
	options: ClientOptions = {},
): Promise<Client> {
	const baseUrl = (
		options.baseUrl ??
		process.env["PIPESMITH_URL"] ??
		DEFAULT_BASE_URL
	).replace(/\/$/, "");
	const timeoutMs = options.timeoutMs ?? 120_000;

	// Read once at construction; the CA does not change under us mid-run.
	let ca: string | undefined;
	if (options.caPath !== null) {
		const caPath = options.caPath ?? DEFAULT_CA_PATH;
		const file = Bun.file(caPath);
		// Absent CA is not fatal - the user may have trusted it in the Windows
		// store already (certutil -addstore), in which case plain fetch works.
		if (await file.exists()) ca = await file.text();
	}

	const request = async <T>(
		method: string,
		path: string,
		init: RequestInit = {},
	): Promise<T> => {
		const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
		let response: Response;
		try {
			response = await fetch(url, {
				...init,
				method,
				signal: AbortSignal.timeout(timeoutMs),
				...(ca ? { tls: { ca } } : {}),
			} as RequestInit);
		} catch (cause) {
			throw new PipeSmithUnreachableError(baseUrl, cause);
		}

		const text = await response.text();
		if (!response.ok) {
			throw new PipeSmithError(response.status, method, path, text);
		}
		if (!text) return undefined as T;
		try {
			return redactSecrets(JSON.parse(text)) as T;
		} catch {
			// A couple of routes return bare strings (e.g. GET /).
			return text as T;
		}
	};

	const withJson = (body: unknown): RequestInit =>
		body === undefined
			? {}
			: {
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body),
				};

	return {
		baseUrl,
		get: (path) => request("GET", path),
		post: (path, body) => request("POST", path, withJson(body)),
		put: (path, body) => request("PUT", path, withJson(body)),
		del: (path) => request("DELETE", path),
		postForm: (path, form) => request("POST", path, { body: form }),
	};
}
