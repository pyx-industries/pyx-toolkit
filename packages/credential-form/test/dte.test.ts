import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { check, emptyValue, readSchema, toCredential, type Group } from '../src/index.js';
import { checkType, credentialFor, render, said } from './helpers.js';
import { DTE, STATES } from '../src/types/dte.js';

const form = readSchema(DTE.schema, DTE.wording);
const kinds = form.item()!.options();
const product = (name: string, amount: string) => ({ product: { name, idGranularity: 'One batch', id: 'https://example.com/products/1' }, quantity: { value: amount, unit: 'KGM' } });
const step = (name: string, code: string) => ({ name, code, schemeName: 'Example step list', schemeId: 'https://example.com/lists/steps' });
const mill = { name: 'Example Wool Mill', id: 'https://example.com/facilities/1' };
const start = (kind: string) => emptyValue(kinds.find((k) => k.key === kind)!) as Group;
const events: Record<string, Group> = {
  MakeEvent: { ...start('MakeEvent'), name: 'Wool spun into yarn', eventDate: '2026-11-20T09:00', activityType: step('Spinning', 'SPIN'), madeAtFacility: mill, inputProduct: [product('Merino wool', '120')], outputProduct: [product('Merino wool yarn', '100')] },
  MoveEvent: { ...start('MoveEvent'), name: 'Wool sent to the mill', eventDate: '2026-11-18T07:30', activityType: step('Sending', 'SEND'), fromFacility: { name: 'Example Farm', id: 'https://example.com/facilities/2' }, toFacility: mill, movedProduct: [product('Merino wool', '120')] },
  ModifyEvent: { ...start('ModifyEvent'), name: 'Yarn inspected', eventDate: '2026-11-21T14:00', activityType: step('Checking', 'CHECK'), modifiedAtFacility: mill, modifiedProduct: [product('Merino wool yarn', '100')] },
};

describe('the DTE on the shared form', () => {
  it('asks what kind of event it was before anything else', () => {
    expect(kinds.map((k) => k.label)).toEqual(['Made', 'Moved', 'Changed or checked']);
    expect(check(DTE.schema, credentialFor(DTE, emptyValue(form)))).toEqual({ 'credentialSubject/0': 'Choose one of these first.' });
  });
  it.each(Object.entries(events))('%s: a filled-in one is valid, and its template shows it', (kind, event) => {
    const credential = credentialFor(DTE, [{ [kind]: event }]);
    expect(check(DTE.schema, credential)).toEqual({});
    const { main } = render(DTE, credential);
    for (const text of [event.name as string, said('', event.eventDate as string), `at ${(event.eventDate as string).slice(11)} UTC`, 'Example Wool Mill', 'Merino wool', '1']) expect(main).toContain(text);
    expect(main).toContain(kinds.find((k) => k.key === kind)!.label);
    expect(main).not.toMatch(/MakeEvent|MoveEvent|ModifyEvent/);
  });
  it.each(Object.entries(events))('%s: each required part is missed when it is not there', (kind, event) => {
    for (const f of kinds.find((k) => k.key === kind)!.fields().filter((x) => x.required)) {
      const found = Object.keys(check(DTE.schema, credentialFor(DTE, [{ [kind]: { ...event, [f.key]: emptyValue(f) } }])));
      expect(found.length > 0 && found.every((k) => k.startsWith(`credentialSubject/0/${f.key}`)), `${f.key}: ${found}`).toBe(true);
    }
  });
  it('can hold several events, each with an ID of its own', () => {
    const credential = credentialFor(DTE, Object.entries(events).map(([kind, event]) => ({ [kind]: event })));
    expect(check(DTE.schema, credential)).toEqual({});
    expect(new Set((credential.credentialSubject as { id: string }[]).map((e) => e.id)).size).toBe(3);
  });
  it('has plain words for every state the schema allows, the same in the template', () => {
    expect(STATES.map((s) => s.value)).toEqual(DTE.schema.$defs!.EventProduct!.properties!.disposition!.enum);
    for (const file of ['untp-dte-v1.html', 'untp-dte-v2.html']) {
      const html = readFileSync(new URL(`../assets/render-templates/${file}`, import.meta.url), 'utf8');
      for (const { value, label } of STATES) expect(html, file).toContain(` ${value}="${label}"`);
    }
  });
  checkType(DTE, /\/(unit|role|idGranularity|disposition)$/);
});
