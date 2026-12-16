export { createRiClient, managedDidSuffix, RiHttpError } from './client.js';
export type { RiAuth, RiClient, RiClientOptions } from './client.js';
export { ZitadelTokenProvider, StaticTenantProvider, UserSessionTokenProvider } from './token-provider.js';
export type { TokenProvider } from './token-provider.js';
export { buildRiClient, UserTokenRequiredError } from './factory.js';
export type { BuildRiClientOptions, RiConfig } from './factory.js';
export { RiLibraryRecordSchema, RiIssuanceResponseSchema, RiDidRecordSchema } from './types.js';
export { ZitadelAdminClient } from './zitadel-admin.js';
export type {
  DidMethod,
  DidStatus,
  DidType,
  Ed25519PublicJwk,
  LibraryStatus,
  LibraryStatusEntry,
  LibraryVerification,
  RiDidRecord,
  RiIssuanceResponse,
  RiIssuedCredential,
  RiLibraryRecord,
} from './types.js';
