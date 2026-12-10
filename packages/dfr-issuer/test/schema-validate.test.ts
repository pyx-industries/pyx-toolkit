import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateDfr070 } from '../src/schema-validate.js';

/**
 * Baseline test for the vendored UNTP 0.7.0 DFR schema. If the upstream
 * tests-untp checkout exists on this dev machine, run its canonical
 * example through our validator — the UN's own example must validate.
 * In CI (or any env without the checkout) this test self-skips so the
 * build still passes.
 */
const RI_EXAMPLE_PATH = fileURLToPath(
  new URL(
    '../../../../../untp/tests-untp/packages/reference-implementation/src/templates/v0.7.0/digital_facility_record/example-data.json',
    import.meta.url,
  ),
);

describe('UNTP 0.7.0 DFR schema — baseline', () => {
  it('validates the reference-implementation canonical example (skipped if upstream not checked out)', () => {
    if (!existsSync(RI_EXAMPLE_PATH)) {
      console.warn(`[schema-validate] upstream example not present at ${RI_EXAMPLE_PATH}; skipping`);
      return;
    }
    const example = JSON.parse(readFileSync(RI_EXAMPLE_PATH, 'utf8'));
    const result = validateDfr070(example);
    if (!result.valid) {
      // Surface each error path so a schema drift is instantly debuggable.
      console.error(JSON.stringify(result.errors, null, 2));
    }
    expect(result.valid).toBe(true);
  });

  it('rejects a payload missing credentialSubject', () => {
    const result = validateDfr070({
      type: ['DigitalFacilityRecord', 'VerifiableCredential'],
      '@context': [
        'https://www.w3.org/ns/credentials/v2',
        'https://vocabulary.uncefact.org/untp/0.7.0/context/',
      ],
      id: 'https://example.com/dfr/1',
      issuer: { type: ['CredentialIssuer'], id: 'did:web:example.com', name: 'x' },
      validFrom: new Date().toISOString(),
      name: 'x',
    });
    expect(result.valid).toBe(false);
  });
});
