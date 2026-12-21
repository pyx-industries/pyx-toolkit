/**
 * Validates a candidate payload against the vendored UNTP 0.7.0
 * DigitalFacilityRecord JSON Schema (see `./schema/untp-dfr-0.7.0.json`).
 *
 * Use at tests to catch drift before a payload hits the RI; the RI itself
 * runs the same schema, so a payload passing this check will pass the RI's
 * validation step too (it may still fail at later stages — DID ownership,
 * storage, etc.).
 *
 * The schema file is the authoritative v0.7.0 artefact lifted from
 * `untp-utils/artefacts/schema/untp/0.7.0/dfr.json` at tests-untp
 * `reference-implementation-v0.7.3`. Re-vendor when UNTP publishes a new
 * version.
 */

import * as AjvNS from 'ajv/dist/2020.js';
import * as AddFormatsNS from 'ajv-formats';
import type { ErrorObject, ValidateFunction, Options as AjvOptions } from 'ajv/dist/2020.js';
import type { Ajv2020 } from 'ajv/dist/2020.js';
import type { FormatsPluginOptions } from 'ajv-formats';
import schema from './schema/untp-dfr-0.7.0.json' with { type: 'json' };

// ESM-interop shim: ajv + ajv-formats ship as CJS with default exports; we
// need the runtime class constructor via `.default`, typed as a construct
// signature. `typeof Ajv2020` resolves to the class constructor type.
type AjvCtor = new (opts?: AjvOptions) => Ajv2020;
type AddFormatsFn = (ajv: Ajv2020, opts?: FormatsPluginOptions | string[]) => Ajv2020;

const Ajv: AjvCtor = (AjvNS as unknown as { default: AjvCtor }).default ?? (AjvNS as unknown as AjvCtor);
const addFormats: AddFormatsFn = (AddFormatsNS as unknown as { default: AddFormatsFn }).default ?? (AddFormatsNS as unknown as AddFormatsFn);

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const validators = new WeakMap<object, ValidateFunction>();

function getValidator(forSchema: object = schema): ValidateFunction {
  let v = validators.get(forSchema);
  if (!v) {
    v = ajv.compile(forSchema);
    validators.set(forSchema, v);
  }
  return v;
}

export interface SchemaValidationResult {
  valid: boolean;
  errors: ErrorObject[] | null;
}

/** Validate against the UNTP 0.7.0 DFR schema. Non-throwing. */
export function validateDfr070(payload: unknown): SchemaValidationResult {
  return validateAgainst(schema, payload);
}

/**
 * Validate against any UNTP credential schema (each credential kind carries
 * its own; see `credential-kinds.ts`). Compiled once per schema. Non-throwing.
 */
export function validateAgainst(forSchema: object, payload: unknown): SchemaValidationResult {
  const validate = getValidator(forSchema);
  const valid = validate(payload);
  return { valid: valid as boolean, errors: validate.errors ?? null };
}
