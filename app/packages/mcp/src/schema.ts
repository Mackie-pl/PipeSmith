import { z } from "zod";

// PipeSmith's output dialect is intentionally narrower than arbitrary JSON Schema.
// Strict validation avoids silently discarding constraints the backend cannot enforce.
const common = {
  description: z.string().optional(),
  nullable: z.boolean().optional(),
  enum: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).min(1).optional(),
};
const count = z.number().int().nonnegative().optional();
const node: z.ZodType<Record<string, unknown>> = z.lazy(() => z.union([
  z.object({ ...common, type: z.literal("object"), properties: z.record(node).optional(), required: z.array(z.string()).optional(), additionalProperties: z.boolean().optional() }).strict(),
  z.object({ ...common, type: z.literal("array"), items: node, minItems: count, maxItems: count, uniqueItems: z.boolean().optional() }).strict(),
  z.object({ ...common, type: z.literal("string"), minLength: count, maxLength: count, pattern: z.string().optional(), format: z.enum(["date", "time", "date-time", "email", "uri", "uuid"]).optional() }).strict(),
  z.object({ ...common, type: z.enum(["number", "integer"]), min: z.number().optional(), max: z.number().optional() }).strict(),
  z.object({ ...common, type: z.literal("boolean") }).strict(),
]));

export const schemaInput = z.record(z.unknown()).describe(
  'PipeSmith output schema: type object/array/string/number/integer/boolean. Objects have properties and required; arrays require items. Use nullable:true and numeric min/max. $ref, anyOf, type arrays, and minimum/maximum are unsupported. See pipesmith://guide.',
);

export function parseOutputSchema(value: unknown): Record<string, unknown> {
  const parsed = node.safeParse(value);
  if (!parsed.success) {
    throw new Error(`Invalid PipeSmith output schema. Use the dialect in pipesmith://guide. ${parsed.error.message.slice(0, 2500)}`);
  }
  return parsed.data;
}
