// Reading a record: from the signed file to plain details. Reading isn't checking: only the Reference Implementation checks.
import { createDecipheriv } from 'node:crypto';

const PREFIX = 'data:application/vc+jwt,';
const TYPES = { DigitalFacilityRecord: 'DFR', DigitalProductPassport: 'DPP', DigitalConformityCredential: 'DCC', DigitalTraceabilityEvent: 'DTE', DigitalIdentityAnchor: 'DIA' };
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const list = (v) => (v === undefined || v === null ? [] : [v].flat());

export class NotARecord extends Error {}

/** The signed claims in a stored record, or an error that says why it isn't one. */
export function readRecord(bytes) {
  const raw = Buffer.from(bytes).toString('utf8').trim();
  if (/^\s*<(!doctype|html)/i.test(raw)) throw new NotARecord("That's a web page, not the record itself. On the record's page in Pyx, press \"Download (.json)\" and choose that file here.");
  let token = raw, shown;
  if (!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(raw)) {
    let d;
    try { d = JSON.parse(raw); } catch { throw new NotARecord("That isn't a record: it isn't a JSON file. On the record's page in Pyx, press \"Download (.json)\" and choose that file here."); }
    if (d?.cipherText) throw new NotARecord('That record is locked with a key, and this page only takes records that are open. Records from Pyx normally are.');
    if (typeof d?.id !== 'string' || !d.id.startsWith(PREFIX)) throw new NotARecord("That file isn't a signed record. Choose the file you got with \"Download (.json)\" on the record's page in Pyx.");
    token = d.id.slice(PREFIX.length); shown = d;
  }
  let claims;
  try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')); } catch { throw new NotARecord("That file is damaged: the details in it can't be read. Download it again and choose the new file."); }
  const type = list(claims?.type).map((t) => TYPES[t]).find(Boolean);
  if (!type) throw new NotARecord("That's a signed file, but not one of the UN's record types, so it doesn't belong in this library.");
  return { claims, type, file: shown ?? { '@context': ['https://www.w3.org/ns/credentials/v2'], type: 'EnvelopedVerifiableCredential', id: PREFIX + token } };
}

/** The Reference Implementation locks its own copy of a record you brought over, and gives us the key to open it. */
export function unlock(bytes, key) {
  const d = JSON.parse(Buffer.from(bytes).toString('utf8'));
  if (!d.cipherText || !key) return bytes;
  const b = (x) => Buffer.from(x, 'base64'), c = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), b(d.iv));
  c.setAuthTag(b(d.tag));
  return Buffer.concat([c.update(b(d.cipherText)), c.final()]);
}

/** Where the DID page of a did:web address is. */
export function didPage(did) {
  const m = /^did:web:([^:#?]+)((?::[^:#?]+)*)$/.exec(did ?? '');
  if (!m) return null;
  const path = m[2] ? m[2].replaceAll(':', '/') : '/.well-known';
  try { return new URL(`https://${decodeURIComponent(m[1])}${path}/did.json`).href; } catch { return null; }
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (c) => { const t = text(c?.countryName) || text(c?.countryCode) || text(c); return /^[A-Z]{2}$/.test(t) ? regions.of(t) : t; };

/** Every detail in a facility record, as [label, value] pairs in plain words. */
export function details(claims) {
  const product = list(claims.type).includes('DigitalProductPassport');
  const f = list(claims.credentialSubject)[0] ?? {}, a = f.address ?? {}, at = f.locationInformation?.geoLocation, percent = (n) => (typeof n === 'number' ? `${+(n * 100).toFixed(2)}%` : '');
  const class_ = (c) => [text(c?.name), c?.code ? `(${[text(c.schemeName), text(c.code)].filter(Boolean).join(' ')})` : ''].filter(Boolean).join(' ');
  return {
    name: text(claims.name), facility: text(f.name), issuerName: text(claims.issuer?.name), issuerDid: text(claims.issuer?.id) || text(claims.issuer), validFrom: text(claims.validFrom), validUntil: text(claims.validUntil), id: text(claims.id),
    statusLists: [...new Set(list(claims.credentialStatus).map((s) => text(s?.statusListCredential)).filter(Boolean))],
    rows: [
      [product ? 'Product' : 'Facility', text(f.name)],
      ['Description', text(f.description)],
      ['What it does', list(f.processCategory).map(class_).filter(Boolean).join('\n')],
      ['Address', [a.streetAddress, [text(a.addressLocality), text(a.addressRegion), text(a.postalCode)].filter(Boolean).join(' '), country(a.addressCountry)].map(text).filter(Boolean).join('\n')],
      ['Country', country(f.countryOfOperation) === country(a.addressCountry) ? '' : country(f.countryOfOperation)],
      ['Location', typeof at?.latitude === 'number' && typeof at?.longitude === 'number' ? `${at.latitude}, ${at.longitude}` : ''],
      ['Materials it uses', list(f.materialUsage?.materialConsumed).map((m) => [`${text(m.name)}: ${percent(m.massFraction)} of the total weight`, class_(m.materialType), country(m.originCountry) && `from ${country(m.originCountry)}`, typeof m.recycledMassFraction === 'number' && `${percent(m.recycledMassFraction)} recycled`, m.hazardous === true && 'hazardous'].filter(Boolean).join(', ')).join('\n')],
      ['Related documents', list(f.relatedDocument).map((d) => `${text(d.linkName)}: ${text(d.linkURL)}`).join('\n')],
      [`The ${product ? 'product' : 'facility'}'s own ID`, text(f.id)],
    ].filter(([, v]) => v),
  };
}
