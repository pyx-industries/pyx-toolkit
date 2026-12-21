/**
 * What an app imports, through the package's own name and exports map (the built `dist`, as an app gets
 * it), so a part that is in the source but not exported shows up here. `npm test` builds first.
 */
import { expect, it } from 'vitest';
import * as types from '@pyx-industries/credential-form/types';
import { DCC_SELF_DECLARATION, selfDeclarationProblems, type SelfDeclarationParts } from '@pyx-industries/credential-form/types';
import { buildCredential } from '@pyx-industries/credential-form';

it("exports the DCC self-declaration's own check from /types, as the README imports it", () => {
  expect(typeof types.selfDeclarationProblems).toBe('function');
  const issuer = { id: 'did:web:example.com', name: 'Example Wool Mill' };
  const credential = (issuedToParty: object) =>
    buildCredential({
      schema: DCC_SELF_DECLARATION.schema,
      id: 'urn:uuid:00000000-0000-4000-8000-000000000000',
      name: 'Recycled wool declaration',
      issuer,
      subject: { issuedToParty },
    }) as SelfDeclarationParts;
  expect(selfDeclarationProblems(credential({ type: ['Party'], ...issuer }))).toEqual({});
  expect(Object.keys(selfDeclarationProblems(credential({ type: ['Party'], id: 'did:web:other.example.com', name: 'Someone Else' })))).toEqual([
    'credentialSubject/issuedToParty/id',
    'credentialSubject/issuedToParty/name',
  ]);
});
