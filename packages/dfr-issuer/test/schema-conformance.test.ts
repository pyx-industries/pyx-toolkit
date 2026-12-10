import { describe, it, expect } from 'vitest';
import { buildDfrPayload, type DfrInput, type Classification } from '../src/build-dfr-payload.js';
import { validateDfr070 } from '../src/schema-validate.js';

const CPC_COPPER: Classification = {
  code: '14110',
  name: 'Copper ores and concentrates',
  schemeId: 'https://unstats.un.org/unsd/classifications/Econ/cpc/',
  schemeName: 'UN Central Product Classification (CPC)',
};

const CPC_MINING: Classification = {
  code: '14290',
  name: 'Other non-ferrous metal ores and concentrates',
  schemeId: 'https://unstats.un.org/unsd/classifications/Econ/cpc/',
  schemeName: 'UN Central Product Classification (CPC)',
};

function minimalInput(): DfrInput {
  return {
    internalName: 'Internal reference — not in the VC',
    credentialName: 'Sunny Acres Facility Record',
    facility: {
      id: 'https://community.pyx.io/facilities/f-001',
      name: 'Sunny Acres Mine',
      description: 'Small-scale copper mine.',
      countryOfOperationCode: 'AU',
      functions: [CPC_MINING],
      address: {
        streetAddress: '1 Mine Road',
        postalCode: '2900',
        addressLocality: 'Canberra',
        addressRegion: 'ACT',
        addressCountryCode: 'AU',
      },
      locationInformation: {
        plusCode: 'https://plus.codes/4RR72222+22',
        geoLocation: { latitude: -35.28, longitude: 149.13 },
      },
    },
    materials: [],
    externalCredentials: [],
  };
}

describe('buildDfrPayload — UNTP 0.7.0 conformance', () => {
  const baseArgs = {
    issuerDid: 'did:web:community.pyx.io:users:alice',
    issuerName: 'Alice',
    appPublicUrl: 'https://community.pyx.io',
  };

  it('minimal input produces a schema-valid payload', () => {
    const payload = buildDfrPayload({ ...baseArgs, input: minimalInput() });
    const result = validateDfr070(payload);
    if (!result.valid) console.error(JSON.stringify(result.errors, null, 2));
    expect(result.valid).toBe(true);
  });

  it('payload with mined materials validates', () => {
    const input = minimalInput();
    input.materials = [
      {
        materialType: CPC_COPPER,
        materialName: 'Copper ore',
        originCountryCode: 'AU',
        massFraction: 1,
        hazardous: false,
      },
    ];
    const payload = buildDfrPayload({ ...baseArgs, input });
    const result = validateDfr070(payload);
    if (!result.valid) console.error(JSON.stringify(result.errors, null, 2));
    expect(result.valid).toBe(true);
  });

  it('payload with secondary (recycled) materials validates', () => {
    const input = minimalInput();
    input.materials = [
      {
        materialType: CPC_COPPER,
        materialName: 'Recycled copper',
        originCountryCode: 'AU',
        massFraction: 0.3,
        recycledMassFraction: 1,
      },
    ];
    const payload = buildDfrPayload({ ...baseArgs, input });
    const result = validateDfr070(payload);
    if (!result.valid) console.error(JSON.stringify(result.errors, null, 2));
    expect(result.valid).toBe(true);
  });

  it('payload with external conformity credential links validates', () => {
    const input = minimalInput();
    input.externalCredentials = [
      {
        linkURL: 'https://credentials.example-cab.org/dcc/abc',
        linkName: 'Example DCC',
        linkType: 'https://test.uncefact.org/vocabulary/linkTypes/dcc',
      },
    ];
    const payload = buildDfrPayload({ ...baseArgs, input });
    const result = validateDfr070(payload);
    if (!result.valid) console.error(JSON.stringify(result.errors, null, 2));
    expect(result.valid).toBe(true);
  });

  it('credentialName flows through as the top-level `name`', () => {
    const payload = buildDfrPayload({ ...baseArgs, input: minimalInput() });
    expect((payload as { name?: string }).name).toBe('Sunny Acres Facility Record');
  });

  it('internalName is never embedded in the payload', () => {
    const payload = buildDfrPayload({ ...baseArgs, input: minimalInput() });
    expect(JSON.stringify(payload)).not.toContain('Internal reference');
  });

  it('type order is [DigitalFacilityRecord, VerifiableCredential]', () => {
    const payload = buildDfrPayload({ ...baseArgs, input: minimalInput() });
    expect((payload as { type?: string[] }).type).toEqual([
      'DigitalFacilityRecord',
      'VerifiableCredential',
    ]);
  });

  it('@context includes the UNTP 0.7.0 unified context url', () => {
    const payload = buildDfrPayload({ ...baseArgs, input: minimalInput() });
    expect((payload as { '@context'?: string[] })['@context']).toContain(
      'https://vocabulary.uncefact.org/untp/0.7.0/context/',
    );
  });
});
