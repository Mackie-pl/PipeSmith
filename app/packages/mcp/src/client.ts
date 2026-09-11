import { resolve } from "node:path";

export interface ApiClient {
  get<T = unknown>(path: string): Promise<T>;
  post<T = unknown>(path: string, body?: unknown): Promise<T>;
  put<T = unknown>(path: string, body: unknown): Promise<T>;
}

// Provider records embed credentials, including inside GET /models.
export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [
    key, /^(api[-_]?key|encryptedKey|authorization|access[-_]?token|secret|password)$/i.test(key)
      ? "[redacted]" : redactSecrets(inner),
  ]));
}

export async function createApiClient(options: {
  baseUrl?: string;
  caPath?: string | null;
  timeoutMs?: number;
} = {}): Promise<ApiClient> {
  const baseUrl = new URL(options.baseUrl ?? process.env.PIPESMITH_URL ?? "https://localhost:3000");
  if (!["http:", "https:"].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
    throw new Error("PIPESMITH_URL must be an HTTP(S) URL without embedded credentials.");
  }
  const timeoutMs = options.timeoutMs ?? Number(process.env.PIPESMITH_TIMEOUT_MS ?? 30000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) {
    throw new Error("PIPESMITH_TIMEOUT_MS must be an integer between 1 and 120000.");
  }
  const configuredCa = options.caPath ?? process.env.PIPESMITH_CA_PATH;
  const caPath = configuredCa ?? resolve(import.meta.dir, "../../../..", "certs/ca.pem");
  let ca: string | undefined;
  if (baseUrl.protocol === "https:" && options.caPath !== null) {
    const file = Bun.file(caPath);
    if (await file.exists()) ca = await file.text();
    else if (configuredCa) throw new Error(`CA certificate not found: ${caPath}`);
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${baseUrl.href.replace(/\/$/, "")}${path}`;
    let response: Response;
    let text: string;
    try {
      response = await fetch(url, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        ...(ca ? { tls: { ca } } : {}),
        ...(body === undefined ? {} : {
          headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        }),
      });
      text = await response.text();
    } catch {
      throw new Error(`${method} ${path}: backend unavailable or request timed out. Check PIPESMITH_URL, the CA certificate, and that PipeSmith is running. A timed-out write may have succeeded; inspect existing records before retrying.`);
    }
    let data: unknown;
    try { data = text ? redactSecrets(JSON.parse(text)) : null; }
    catch { throw new Error(`${method} ${path}: backend returned non-JSON (HTTP ${response.status}). Check the backend URL and logs.`); }
    if (!response.ok) {
      throw new Error(`${method} ${path}: HTTP ${response.status}: ${JSON.stringify(data).slice(0, 2000)}`);
    }
    return data as T;
  }
  return {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body),
    put: (path, body) => request("PUT", path, body),
  };
}
