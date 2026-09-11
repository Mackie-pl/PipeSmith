import { readFile, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { detectImportFormat, jsonRecords, parseExampleImport, parseJsonDocument, pointerSegment, suggestJsonOptions, type ExampleImportOptions, type ImportFormat } from '../../be/src/types/example-import';

const row = z.object({
  inputData: z.union([z.string(), z.record(z.unknown())]),
  expectedOutput: z.unknown().optional(),
  expectedOutputType: z.enum(['STRING', 'JSON', 'ENUM']).optional(),
  fileURLs: z.array(z.string().url().refine(s => /^https?:\/\//i.test(s))).max(20).optional(),
});

export async function readLocalText(path: string) {
  if (!isAbsolute(path)) throw new Error('Use an absolute path on the MCP server host.');
  const info = await stat(path);
  if (!info.isFile() || info.size > 20 * 1024 * 1024) throw new Error('Expected a regular UTF-8 file of at most 20 MiB.');
  const bytes = await readFile(path);
  if (bytes.length > 20 * 1024 * 1024) throw new Error('File exceeds 20 MiB.');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('File must contain valid UTF-8; convert its encoding before importing.'); }
}

export async function readExamples(path: string, format?: ImportFormat, mapping?: { inputData: string; expectedOutput?: string; fileURLs?: string }, options: ExampleImportOptions = {}) {
  const text = await readLocalText(path);
  const selectedFormat = format ?? detectImportFormat(text, path);
  if (selectedFormat === 'csv') {
    if (mapping) throw new Error('For CSV use options.inputColumn and options.outputColumn (zero-based), not mapping.');
    const rows = parseExampleImport(text, { ...options, format: 'csv' });
    if (rows.length > 1000) throw new Error('Import between 1 and 1000 examples per file.');
    return rows;
  }
  const document = selectedFormat === 'json' ? parseJsonDocument(text)
    : text.split(/\r?\n/).flatMap((line, i) => {
      if (!line.trim()) return [];
      try { return [JSON.parse(line)]; } catch { throw new Error(`Invalid JSON on line ${i + 1}`); }
    });
  const config = { ...suggestJsonOptions(document, options.recordsPath), ...options, format: 'json' as const };
  if (mapping) {
    config.inputPath = '/' + pointerSegment(mapping.inputData);
    if (mapping.expectedOutput !== undefined) config.outputPath = '/' + pointerSegment(mapping.expectedOutput);
  }
  const values = jsonRecords(document, config.recordsPath ?? '');
  if (!values.length || values.length > 1000) throw new Error('Import between 1 and 1000 examples per file.');
  const rows = parseExampleImport(JSON.stringify(document), config);
  return rows.map((example, i) => {
    const value = values[i];
    const data = value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
    const filesKey = mapping?.fileURLs ?? 'fileURLs';
    const parsed = row.safeParse({
      ...example,
      fileURLs: Object.hasOwn(data, filesKey) ? data[filesKey] : undefined,
      expectedOutputType: options.outputType && options.outputType !== 'auto'
        ? options.outputType : data.expectedOutputType ?? example.expectedOutputType,
    });
    if (!parsed.success) throw new Error(`Invalid example row ${i + 1}: ${parsed.error.issues.map(e => e.path.join('.') + ' ' + e.message).join('; ')}`);
    return { ...parsed.data, expectedOutputType: parsed.data.expectedOutputType ?? (typeof parsed.data.expectedOutput === 'string' ? 'STRING' : 'JSON') };
  });
}
