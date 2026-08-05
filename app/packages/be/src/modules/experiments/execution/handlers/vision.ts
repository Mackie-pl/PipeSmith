/**
 * VISION handler - reserved for traditional ML vision models
 * (classifiers, object detectors, segmentation, dedicated OCR engines, ...),
 * i.e. models that are NOT chat LLMs and do not speak the chat completions API.
 *
 * Processing images or PDFs with a multimodal LLM is NOT this handler:
 * that goes through the regular LLM handler (`./llm/llm.ts`), which attaches
 * the example's image/PDF files to the chat request as multimodal content
 * parts. See `./llm/attachments.ts`.
 *
 * Not implemented yet - the handler type exists in the schema so pipelines can
 * reference it once a vision model runtime is wired up. Until then it is not
 * registered in the HandlerRegistry.
 */

export {};
