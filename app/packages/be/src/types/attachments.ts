/**
 * Canonical list of file types that can be attached to an Example and sent to
 * an LLM as multimodal input. Shared by the upload validation and the LLM
 * handler so both stay in sync.
 *
 * NOTE: this is about LLM (multimodal chat) input, not about the VISION
 * handler, which is reserved for traditional ML vision models.
 */
export const IMAGE_MIME_TYPES = [
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/gif",
] as const;

export const DOCUMENT_MIME_TYPES = ["application/pdf"] as const;

export const ALLOWED_ASSET_MIME_TYPES = [
	...IMAGE_MIME_TYPES,
	...DOCUMENT_MIME_TYPES,
] as const;

export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];
export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];
export type AssetMimeType = (typeof ALLOWED_ASSET_MIME_TYPES)[number];

const normalize = (mimeType: string | null | undefined) =>
	mimeType?.split(";")[0].trim().toLowerCase() ?? "";

export const isImageMimeType = (
	mimeType: string | null | undefined,
): boolean => IMAGE_MIME_TYPES.includes(normalize(mimeType) as ImageMimeType);

export const isDocumentMimeType = (
	mimeType: string | null | undefined,
): boolean =>
	DOCUMENT_MIME_TYPES.includes(normalize(mimeType) as DocumentMimeType);

export const isSupportedAssetMimeType = (
	mimeType: string | null | undefined,
): boolean => isImageMimeType(mimeType) || isDocumentMimeType(mimeType);

export const normalizeMimeType = normalize;
