/**
 * The five UNTP 0.7.0 credential types. Their schemas are UNTP's own (CC BY 4.0). The README says where
 * each schema and list comes from.
 */
import type { CredentialType } from './credential-type.js';
import { DCC } from './dcc.js';
import { DFR } from './dfr.js';
import { DIA } from './dia.js';
import { DPP } from './dpp.js';
import { DTE } from './dte.js';

export type { CredentialType };
export { DCC, DFR, DIA, DPP, DTE };
export const TYPES = { dpp: DPP, dfr: DFR, dcc: DCC, dte: DTE, dia: DIA };

// For writing the wording of another type.
export * from './lists.js';
export * from './words.js';
