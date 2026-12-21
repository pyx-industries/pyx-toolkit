/**
 * Checks shared by every credential kind when a stored credential is viewed:
 * ask the RI whether it is valid and ours, and read the signed claims back
 * from the RI's storage. Moved here unchanged from verify-dfr.ts.
 */

import type { RiClient } from '@pyx-industries/ri-client';
import type { RenderMethod } from './credential-kinds.js';

export type TrustState =
  | { status: 'verified'; label: string }
  | { status: 'unverified'; label: string; reason: string };

/**
 * The RI says yes to any valid credential, whoever issued it. So the badge also
 * needs the digest we saved when issuing (same contents) and our issuer.
 */
export async function checkWithRi(
  riClient: RiClient | null | undefined,
  uri: string | null,
  digestMultibase: string | null | undefined,
  issuerDid: string,
): Promise<TrustState> {
  if (riClient && uri && digestMultibase) {
    try {
      const result = await riClient.verifyCredential({ uri, digestMultibase });
      if (result.verified && result.issuerDid !== issuerDid) {
        return { status: 'unverified', label: 'Not valid', reason: 'Somebody else issued this credential.' };
      }
      if (result.verified) return { status: 'verified', label: 'Signature verified' };
      return { status: 'unverified', label: 'Not valid', reason: result.error ?? 'The check failed.' };
    } catch {
      // No answer isn't a failed check, so say which one it is.
    }
  }
  return { status: 'unverified', label: 'Not checked', reason: "The signature couldn't be checked just now." };
}

/**
 * Pulls the stored EnvelopedVerifiableCredential from the RI's storage
 * service and extracts the signed VC claims from the compact JWS. We're
 * decoding, not verifying — the RI's `verification.checks.proof: pass`
 * on the library record already attests to the signature.
 */
export async function fetchAndDecodeArtifact(storageUri: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(storageUri);
    if (!res.ok) return null;
    const artifact = (await res.json()) as { id?: unknown };
    if (typeof artifact.id !== 'string') return null;
    const prefix = 'data:application/vc+jwt,';
    if (!artifact.id.startsWith(prefix)) return null;
    const jws = artifact.id.slice(prefix.length);
    const parts = jws.split('.');
    if (parts.length !== 3) return null;
    const payloadB64 = parts[1]!;
    const padded = payloadB64 + '==='.slice((payloadB64.length + 3) % 4);
    const buf = Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const claims = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
    return claims;
  } catch {
    return null;
  }
}

/** The credential's own template, so a credential stays on the template it was signed with. */
export function ownRenderMethod(claims: Record<string, unknown> | null): RenderMethod | null {
  const methods = Array.isArray(claims?.renderMethod) ? (claims.renderMethod as Partial<RenderMethod>[]) : [];
  const own = methods.find((m) => m?.type?.[0] === 'RenderTemplate2024' && m.url && m.digestMultibase);
  return own ? (own as RenderMethod) : null;
}
