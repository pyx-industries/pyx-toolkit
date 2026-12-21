/** Wraps a subject in the parts every UNTP credential shares. */
import type { JsonSchema } from './model.js';

export interface CredentialParts {
  schema: JsonSchema;
  id: string;
  name: string;
  issuer: { id: string; name: string };
  subject: unknown;
  validFrom?: Date;
  template?: { name: string; url: string; digestMultibase: string };
}

export function buildCredential(p: CredentialParts): Record<string, unknown> {
  const fixed = (key: string) => p.schema.properties?.[key]?.default;
  return {
    type: fixed('type'),
    '@context': fixed('@context'),
    id: p.id,
    issuer: { type: issuerType(p.schema), ...p.issuer },
    validFrom: (p.validFrom ?? new Date()).toISOString(),
    name: p.name,
    credentialSubject: p.subject ?? {},
    ...(p.template ? { renderMethod: [{ type: ['RenderTemplate2024'], mediaType: 'text/html', ...p.template }] } : {}),
  };
}

/** UNTP 0.7.0 calls the issuer a `CredentialIssuer`; the 1.0 draft calls it a `Party`. Each schema says which. */
function issuerType(schema: JsonSchema): unknown {
  let issuer = schema.properties?.issuer;
  for (let hops = 0; issuer?.$ref && hops < 5; hops++) issuer = schema.$defs?.[issuer.$ref.replace('#/$defs/', '')];
  return issuer?.properties?.type?.default ?? ['CredentialIssuer'];
}
