import Ajv from 'ajv';
import { asOutputSchema, toJsonSchema } from '../../types/output-schema';

const ajv = new Ajv({ allErrors: true });

/** Null clears ground truth; falsy values such as false, zero and "" are values. */
export function validateExpectedOutput(schema: unknown, value: unknown): void {
  if (value === undefined || value === null || schema === null || schema === undefined) return;
  const dialect = asOutputSchema(schema);
  if (!dialect) throw new Error('Scenario output schema is invalid. Fix it before adding ground truth.');
  const validate = ajv.compile(toJsonSchema(dialect));
  if (!validate(value)) {
    throw new Error('expectedOutput does not match the scenario schema: ' +
      (validate.errors ?? []).slice(0, 10).map(e => `${e.dataPath || '/'} ${e.message}`).join('; '));
  }
}
