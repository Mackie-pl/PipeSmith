import fs from "fs";
import type { ChatCompletionContentPart } from "openai/resources/index";
import { resolveStoragePath } from "@be/modules/files/service";
import {
	isDocumentMimeType,
	isImageMimeType,
	isSupportedAssetMimeType,
	normalizeMimeType,
} from "@be/types/attachments";
import type { LLMHandlerConfig } from "@be/types/handler.config";
import type { HandlerInput } from "../../types/types";

/**
 * A file that can be sent to a multimodal LLM as part of the user message.
 * This is the standard LLM path for images and PDFs - the VISION handler type
 * is reserved for traditional ML vision models.
 */
export interface LLMAttachment {
	id?: number;
	filename: string;
	storageKey?: string | null;
	sourceUrl?: string | null;
	mimeType?: string | null;
}

export interface SkippedAttachment {
	filename: string;
	reason: string;
}

/** Total payload cap for inlined attachments (base64 inflates by ~33%) */
const MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** Modality names as reported by providers (OpenRouter-style) */
const IMAGE_MODALITY = "image";
const FILE_MODALITY = "file";

const isAttachmentLike = (value: unknown): value is LLMAttachment =>
	!!value &&
	typeof value === "object" &&
	"filename" in value &&
	typeof (value as LLMAttachment).filename === "string";

const attachmentKey = (attachment: LLMAttachment) =>
	attachment.id !== undefined
		? `id:${attachment.id}`
		: `src:${attachment.storageKey ?? attachment.sourceUrl ?? attachment.filename}`;

/**
 * Gather every file available to this step: the example's own files plus any
 * files forwarded by dependency steps (the ENTRY handler passes them through).
 */
export function collectAttachments(input: HandlerInput): LLMAttachment[] {
	const collected: LLMAttachment[] = [...(input.example.files ?? [])];

	const collectFrom = (value: unknown, depth = 0) => {
		if (depth > 2 || !value || typeof value !== "object") return;
		const record = value as Record<string, unknown>;
		if (Array.isArray(record["files"])) {
			collected.push(...record["files"].filter(isAttachmentLike));
		}
		if (record["_byStep"] && typeof record["_byStep"] === "object") {
			for (const stepOutput of Object.values(
				record["_byStep"] as Record<string, unknown>,
			)) {
				collectFrom(stepOutput, depth + 1);
			}
		}
	};

	for (const output of Object.values(input.dependencies ?? {})) {
		collectFrom(output);
	}

	const seen = new Set<string>();
	return collected.filter((attachment) => {
		const key = attachmentKey(attachment);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/**
 * Decide which of the available files should actually be sent, based on the
 * step config and (when known) the model's declared input modalities.
 */
export function selectAttachments(
	attachments: LLMAttachment[],
	options: {
		mode?: NonNullable<LLMHandlerConfig["attachFiles"]>;
		inputModalities?: string[] | null;
	},
): { selected: LLMAttachment[]; skipped: SkippedAttachment[] } {
	const mode = options.mode ?? "auto";
	const selected: LLMAttachment[] = [];
	const skipped: SkippedAttachment[] = [];

	if (mode === "none") {
		return { selected, skipped };
	}

	const modalities = options.inputModalities?.length
		? options.inputModalities.map((modality) => modality.toLowerCase())
		: null;

	for (const attachment of attachments) {
		const isImage = isImageMimeType(attachment.mimeType);
		const isDocument = isDocumentMimeType(attachment.mimeType);

		if (!isSupportedAssetMimeType(attachment.mimeType)) {
			skipped.push({
				filename: attachment.filename,
				reason: `unsupported type "${normalizeMimeType(attachment.mimeType) || "unknown"}"`,
			});
			continue;
		}

		if (mode === "images" && !isImage) {
			skipped.push({
				filename: attachment.filename,
				reason: "step is configured to send images only",
			});
			continue;
		}

		if (mode === "documents" && !isDocument) {
			skipped.push({
				filename: attachment.filename,
				reason: "step is configured to send documents only",
			});
			continue;
		}

		if (modalities) {
			const required = isImage ? IMAGE_MODALITY : FILE_MODALITY;
			if (!modalities.includes(required)) {
				skipped.push({
					filename: attachment.filename,
					reason: `model does not accept "${required}" input`,
				});
				continue;
			}
		}

		selected.push(attachment);
	}

	return { selected, skipped };
}

/**
 * Web-standard base64 encoding - this file is also part of the admin-fe type
 * graph, where node's `Buffer` is not available.
 */
const toBase64 = (bytes: Uint8Array): string => {
	const CHUNK_SIZE = 0x8000;
	let binary = "";
	for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
		binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE));
	}
	return btoa(binary);
};

const toDataUri = (mimeType: string, bytes: Uint8Array) =>
	`data:${mimeType};base64,${toBase64(bytes)}`;

const readAttachmentBytes = async (
	attachment: LLMAttachment,
	signal?: AbortSignal,
): Promise<Uint8Array> => {
	if (attachment.storageKey) {
		return (await fs.promises.readFile(
			resolveStoragePath(attachment.storageKey),
		)) as unknown as Uint8Array;
	}
	if (attachment.sourceUrl) {
		const response = await fetch(attachment.sourceUrl, { signal });
		if (!response.ok) {
			throw new Error(
				`failed to download (${response.status} ${response.statusText})`,
			);
		}
		return new Uint8Array(await response.arrayBuffer());
	}
	throw new Error("file has neither local storage nor source URL");
};

/**
 * Turn attachments into OpenAI-compatible content parts: images as
 * `image_url`, PDFs as `file` parts with inlined base64 data.
 */
export async function buildAttachmentContentParts(
	attachments: LLMAttachment[],
	options: {
		imageDetail?: NonNullable<LLMHandlerConfig["imageDetail"]>;
		signal?: AbortSignal;
	} = {},
): Promise<{ parts: ChatCompletionContentPart[]; skipped: SkippedAttachment[] }> {
	const parts: ChatCompletionContentPart[] = [];
	const skipped: SkippedAttachment[] = [];
	let totalBytes = 0;

	for (const attachment of attachments) {
		const mimeType = normalizeMimeType(attachment.mimeType);
		const isImage = isImageMimeType(mimeType);

		try {
			// Remote images can be passed by URL - providers fetch them
			// themselves, which keeps the request small.
			if (isImage && !attachment.storageKey && attachment.sourceUrl) {
				parts.push({
					type: "image_url",
					image_url: {
						url: attachment.sourceUrl,
						detail: options.imageDetail ?? "auto",
					},
				});
				continue;
			}

			const bytes = await readAttachmentBytes(attachment, options.signal);
			if (totalBytes + bytes.byteLength > MAX_TOTAL_ATTACHMENT_BYTES) {
				skipped.push({
					filename: attachment.filename,
					reason: `attachment payload limit of ${Math.round(MAX_TOTAL_ATTACHMENT_BYTES / (1024 * 1024))}MB exceeded`,
				});
				continue;
			}
			totalBytes += bytes.byteLength;

			if (isImage) {
				parts.push({
					type: "image_url",
					image_url: {
						url: toDataUri(mimeType, bytes),
						detail: options.imageDetail ?? "auto",
					},
				});
			} else {
				parts.push({
					type: "file",
					file: {
						filename: attachment.filename,
						file_data: toDataUri(mimeType, bytes),
					},
				});
			}
		} catch (error) {
			skipped.push({
				filename: attachment.filename,
				reason:
					error instanceof Error ? error.message : "could not be read",
			});
		}
	}

	return { parts, skipped };
}

const REDACTION_THRESHOLD = 256;

const redactDataUri = (value: string): string => {
	if (!value.startsWith("data:") || value.length <= REDACTION_THRESHOLD) {
		return value;
	}
	const header = value.slice(0, value.indexOf(",") + 1);
	const payloadLength = value.length - header.length;
	return `${header}<redacted ${payloadLength} base64 chars>`;
};

/**
 * Strip inlined file bytes out of a request before it is persisted with the
 * run step - otherwise every run would store megabytes of base64 in the DB.
 */
export function redactAttachmentData<T>(request: T): T {
	return JSON.parse(
		JSON.stringify(request, (_key, value: unknown) =>
			typeof value === "string" ? redactDataUri(value) : value,
		),
	) as T;
}
