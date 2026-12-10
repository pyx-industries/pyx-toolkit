/**
 * Builds the full DfrRenderFields dictionary from a signed UNTP 0.7.0 DFR
 * payload (the plaintext JWS claims extracted from the RI's stored
 * EnvelopedVerifiableCredential). Pre-renders array sections as
 * HTML-safe strings so the template renderer stays simple.
 *
 * Context: the public credential view fetches the credential's stored
 * artifact via the RI's storageUri, decodes the enveloped JWS, and passes
 * the claims here. The template picks up the pre-built HTML via
 * {{{raw}}} placeholders — see `render-template.ts`.
 */

import { DFR_V1_TEMPLATE_URL_PATH } from './render-template.js';
import type { DfrRenderFields } from './render-template.js';
import { escapeHtml } from './render-template.js';

void DFR_V1_TEMPLATE_URL_PATH; // kept exported from the barrel

export interface BuildFieldsOpts {
  credentialUrl: string;
  trust: { class: 'verified' | 'unverified'; label: string };
}

type Classification = {
  code?: unknown;
  name?: unknown;
  schemeId?: unknown;
  schemeName?: unknown;
};

type Material = {
  name?: unknown;
  originCountry?: { countryCode?: unknown; countryName?: unknown };
  materialType?: Classification;
  massFraction?: unknown;
  recycledMassFraction?: unknown;
  hazardous?: unknown;
};

type Link = {
  linkURL?: unknown;
  linkName?: unknown;
  linkType?: unknown;
};

type FacilityAddress = {
  streetAddress?: unknown;
  postalCode?: unknown;
  addressLocality?: unknown;
  addressRegion?: unknown;
  addressCountry?: { countryCode?: unknown; countryName?: unknown };
};

type FacilitySubject = {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  countryOfOperation?: { countryCode?: unknown; countryName?: unknown };
  processCategory?: Classification[];
  address?: FacilityAddress;
  materialUsage?: { materialConsumed?: Material[] };
  relatedDocument?: Link[];
};

type DfrVcPayload = {
  issuer?: { id?: unknown; name?: unknown };
  validFrom?: unknown;
  validUntil?: unknown;
  name?: unknown;
  credentialSubject?: FacilitySubject;
};

function s(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

export function renderFieldsFromVc(payload: DfrVcPayload, opts: BuildFieldsOpts): DfrRenderFields {
  const subject: FacilitySubject = payload.credentialSubject ?? {};
  const issuer = payload.issuer ?? {};
  const country = subject.countryOfOperation ?? {};
  return {
    credentialName: s(payload.name),
    facilityName: s(subject.name),
    facilityId: s(subject.id),
    facilityDescription: s(subject.description),
    countryOfOperation: [s(country.countryName), s(country.countryCode)]
      .filter(Boolean)
      .join(' · '),
    issuerDid: s(issuer.id),
    issuerName: s(issuer.name),
    issuanceDate: s(payload.validFrom),
    validUntil: s(payload.validUntil),
    trustClass: opts.trust.class,
    trustLabel: opts.trust.label,
    credentialUrl: opts.credentialUrl,
    addressHtml: buildAddressHtml(subject.address),
    functionsHtml: buildFunctionsHtml(subject.processCategory ?? []),
    materialsMinedHtml: buildMaterialsHtml(
      (subject.materialUsage?.materialConsumed ?? []).filter((m) => !isRecycled(m)),
      'Mined materials',
    ),
    materialsSecondaryHtml: buildMaterialsHtml(
      (subject.materialUsage?.materialConsumed ?? []).filter((m) => isRecycled(m)),
      'Secondary (recycled) materials',
    ),
    externalCredentialsHtml: buildExternalLinksHtml(subject.relatedDocument ?? []),
  };
}

function isRecycled(m: Material): boolean {
  const v = m.recycledMassFraction;
  return typeof v === 'number' && v > 0;
}

function buildAddressHtml(address: FacilityAddress | undefined): string {
  if (!address) return '';
  const lines = [
    s(address.streetAddress),
    [s(address.addressLocality), s(address.addressRegion), s(address.postalCode)]
      .filter(Boolean)
      .join(' '),
    [s(address.addressCountry?.countryName), s(address.addressCountry?.countryCode)]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean);
  if (lines.length === 0) return '';
  return `<address>${lines.map((l) => escapeHtml(l)).join('<br/>')}</address>`;
}

function buildFunctionsHtml(functions: Classification[]): string {
  if (functions.length === 0) return '';
  const items = functions
    .map((f) => {
      const name = s(f.name);
      const code = s(f.code);
      if (!name && !code) return '';
      const label = name ? `${escapeHtml(name)} <code>${escapeHtml(code)}</code>` : escapeHtml(code);
      return `<li>${label}</li>`;
    })
    .filter(Boolean)
    .join('');
  return items ? `<ul class="chip-list">${items}</ul>` : '';
}

function buildMaterialsHtml(materials: Material[], heading: string): string {
  if (materials.length === 0) return '';
  const rows = materials
    .map((m) => {
      const name = s(m.name);
      const country = s(m.originCountry?.countryName) || s(m.originCountry?.countryCode);
      const label = `${escapeHtml(name)}${country ? ` · ${escapeHtml(country)}` : ''}`;
      return `<li>${label}</li>`;
    })
    .join('');
  return `<h3>${escapeHtml(heading)}</h3><ul>${rows}</ul>`;
}

function buildExternalLinksHtml(links: Link[]): string {
  if (links.length === 0) return '';
  const rows = links
    .map((l) => {
      const url = s(l.linkURL);
      const name = s(l.linkName) || url;
      if (!url) return '';
      return `<li><a href="${escapeHtml(url)}" rel="noreferrer noopener" target="_blank">${escapeHtml(name)}</a></li>`;
    })
    .filter(Boolean)
    .join('');
  return rows ? `<ul>${rows}</ul>` : '';
}
