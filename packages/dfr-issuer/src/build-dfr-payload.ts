/**
 * Build a UNTP 0.7.0-conformant Digital Facility Record credential payload.
 *
 * Matches the UN schema at
 * `https://untp.unece.org/artefacts/schema/v0.7.0/dfr/DigitalFacilityRecord.json`
 * (vendored in `./schema/untp-dfr-0.7.0.json`). Validated by
 * `test/schema-conformance.test.ts` — do not shape-drift this function
 * without updating the schema file and that test together.
 *
 * Input is `DfrInput` (the issuer form's collected data). Output is the
 * credential payload that the RI signs; the RI wraps it in an
 * EnvelopedVerifiableCredential at issuance.
 */

import { randomUUID } from 'node:crypto';
import { buildDfrRenderMethod } from './render-template.js';

const UNTP_070_CONTEXT = 'https://vocabulary.uncefact.org/untp/0.7.0/context/';
const W3C_VC2_CONTEXT = 'https://www.w3.org/ns/credentials/v2';

export interface Classification {
  code: string;
  name: string;
  schemeId: string;
  schemeName: string;
  definition?: string;
}

/**
 * One row of the materials panel. `recycledMassFraction > 0` is the UX
 * signal for "secondary / recycled" material; both mined and secondary
 * rows land in the same `materialConsumed[]` on the credential.
 */
export interface MaterialRow {
  materialType: Classification;
  materialName: string;
  originCountryCode: string;
  massFraction: number;
  recycledMassFraction?: number;
  hazardous?: boolean;
}

export interface ExternalConformityLink {
  linkURL: string;
  linkName: string;
  linkType?: string;
  digestMultibase?: string;
}

/** Form input collected by the DFR issuer UI. */
export interface DfrInput {
  /** Internal reference the issuer sees in their library. Never in the VC. */
  internalName: string;
  /** Credential's own display name (becomes credential.name). */
  credentialName: string;

  facility: {
    /** URL that uniquely identifies this facility. */
    id: string;
    name: string;
    description?: string;
    /** ISO 3166-1 alpha-2 country code. */
    countryOfOperationCode: string;
    /** CPC classifications of what the facility does/processes. */
    functions: Classification[];
    address: {
      streetAddress: string;
      postalCode: string;
      addressLocality: string;
      addressRegion: string;
      /** ISO 3166-1 alpha-2 country code. */
      addressCountryCode: string;
    };
    locationInformation?: {
      plusCode?: string;
      geoLocation?: { latitude: number; longitude: number };
    };
  };

  /** Combined mined + secondary materials — see MaterialRow doc. */
  materials: MaterialRow[];

  /** External conformity credentials attached by URL (ad-hoc until F-05g). */
  externalCredentials: ExternalConformityLink[];
}

/**
 * The 0.7.0 payload shape — kept loose intentionally so the schema is
 * the single source of truth. Downstream code should go through
 * `validateDfr070` rather than this interface for shape guarantees.
 */
export type DfrPayload = Record<string, unknown>;

export interface BuildDfrPayloadArgs {
  issuerDid: string;
  issuerName: string;
  /** Host-level base (no trailing slash). Used for credential.id + renderMethod. */
  appPublicUrl: string;
  input: DfrInput;
  /** Override for tests; defaults to `new Date()`. */
  issuedAt?: Date;
  /** Override for tests; defaults to a random UUID. */
  credentialId?: string;
}

export function buildDfrPayload(args: BuildDfrPayloadArgs): DfrPayload {
  const base = args.appPublicUrl.replace(/\/$/, '');
  const issuedAt = args.issuedAt ?? new Date();
  const credentialUuid = args.credentialId ?? randomUUID();

  const subject: Record<string, unknown> = {
    type: ['Facility'],
    id: args.input.facility.id,
    name: args.input.facility.name,
    countryOfOperation: { countryCode: args.input.facility.countryOfOperationCode },
    processCategory: args.input.facility.functions,
    locationInformation: args.input.facility.locationInformation ?? {},
    address: {
      streetAddress: args.input.facility.address.streetAddress,
      postalCode: args.input.facility.address.postalCode,
      addressLocality: args.input.facility.address.addressLocality,
      addressRegion: args.input.facility.address.addressRegion,
      addressCountry: { countryCode: args.input.facility.address.addressCountryCode },
    },
  };

  if (args.input.facility.description) {
    subject.description = args.input.facility.description;
  }

  if (args.input.materials.length > 0) {
    subject.materialUsage = {
      materialConsumed: args.input.materials.map((m) => ({
        name: m.materialName,
        originCountry: { countryCode: m.originCountryCode },
        materialType: m.materialType,
        massFraction: m.massFraction,
        ...(m.recycledMassFraction !== undefined ? { recycledMassFraction: m.recycledMassFraction } : {}),
        ...(m.hazardous !== undefined ? { hazardous: m.hazardous } : {}),
      })),
    };
  }

  if (args.input.externalCredentials.length > 0) {
    subject.relatedDocument = args.input.externalCredentials.map((ext) => ({
      linkURL: ext.linkURL,
      linkName: ext.linkName,
      ...(ext.linkType ? { linkType: ext.linkType } : {}),
      ...(ext.digestMultibase ? { digestMultibase: ext.digestMultibase } : {}),
    }));
  }

  return {
    type: ['DigitalFacilityRecord', 'VerifiableCredential'],
    '@context': [W3C_VC2_CONTEXT, UNTP_070_CONTEXT],
    id: `${base}/credentials/dfr/${credentialUuid}`,
    issuer: {
      type: ['CredentialIssuer'],
      id: args.issuerDid,
      name: args.issuerName,
    },
    validFrom: issuedAt.toISOString(),
    name: args.input.credentialName,
    credentialSubject: subject,
    renderMethod: [buildDfrRenderMethod(args.appPublicUrl)],
  };
}

