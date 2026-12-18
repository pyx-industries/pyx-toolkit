/**
 * The five UNTP 0.7.0 credential types. Their schemas are UNTP's own (CC BY 4.0). The README says where
 * each schema and list comes from.
 */
import type { CredentialType } from './credential-type.js';
import { DCC, DCC_SELF_DECLARATION, selfDeclarationProblems, type SelfDeclarationParts } from './dcc.js';
import { DCR } from './dcr.js';
import { DFR } from './dfr.js';
import { DIA } from './dia.js';
import { DPP } from './dpp.js';
import { DTE } from './dte.js';

export type { CredentialType, SelfDeclarationParts };
export { DCC, DCC_SELF_DECLARATION, DCR, DFR, DIA, DPP, DTE };
// A self-declaration's own check, next to `check`: it has to be issued to the issuer itself.
export { selfDeclarationProblems };
export const TYPES = { dpp: DPP, dfr: DFR, dcc: DCC, dte: DTE, dia: DIA };
/**
 * Types from an unreleased UNTP version, kept apart so an app has to choose them. Today that's the DCR,
 * from the UNTP 1.0 working draft. Each one's `draft` says what that means.
 */
export const DRAFT_TYPES = { dcr: DCR };

// For writing the wording of another type.
export * from './lists.js';
export * from './words.js';
