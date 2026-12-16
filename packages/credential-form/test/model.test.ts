import { describe, expect, it } from 'vitest';
import { check, chosen, emptyValue, fieldsToAdd, humanise, readSchema, switchTo, toCredential, buildCredential, type Field, type Group, type JsonSchema, type Wording } from '../src/index.js';
import { DCC, DFR, DIA, DPP, DTE } from '../src/types/index.js';

const schemas: Record<string, JsonSchema> = { DIA: DIA.schema, DFR: DFR.schema, DPP: DPP.schema, DCC: DCC.schema, DTE: DTE.schema };

/** Fills a field in the way a person would, using only what the form knows. */
function fill(f: Field, withOptional: boolean, depth = 0): any {
  if (f.kind === 'group') {
    const chosen = f.fields().filter((c) => c.required || (withOptional && depth < 3));
    return Object.fromEntries(chosen.map((c) => [c.key, fill(c, withOptional, depth + 1)]));
  }
  if (f.kind === 'either') return { [f.options()[0]!.key]: fill(f.options()[0]!, withOptional, depth) };
  if (f.kind === 'list') return f.item() ? [fill(f.item()!, withOptional, depth + 1)] : [];
  if (f.kind === 'choice') return f.choices[0];
  return { url: 'https://example.com/x', date: '2026-12-11', datetime: '2026-12-11T09:00', number: '1', yesno: 'yes', file: 'aGk=' }[f.kind as string] ?? 'text';
}
const credential = (schema: JsonSchema, subject: unknown) =>
  buildCredential({ schema, id: 'https://example.com/c/1', name: 'Test', issuer: { id: 'did:web:example.com', name: 'Example' }, subject });

describe.each(Object.entries(schemas))('%s: the form on its own makes a valid credential', (_name, schema) => {
  const form = readSchema(schema);
  it('with only the required fields', () => {
    expect(check(schema, credential(schema, toCredential(form, fill(form, false))))).toEqual({});
  });
  it('with every optional field added too', () => {
    expect(check(schema, credential(schema, toCredential(form, fill(form, true))))).toEqual({});
  });
  it('and an untouched form is refused, naming every required field', () => {
    const problems = check(schema, credential(schema, toCredential(form, emptyValue(form)) ?? {}));
    if (form.kind === 'list') return expect(problems).toEqual({ 'credentialSubject/0': 'Choose one of these first.' });
    // A box reports on the fields inside it, so look for anything at or under each one.
    for (const f of form.fields().filter((x) => x.required && x.key !== 'locationInformation')) {
      expect(Object.keys(problems).some((k) => `${k}/`.startsWith(`credentialSubject/${f.key}/`)), f.key).toBe(true);
    }
  });
});

describe('the DIA form', () => {
  const form = readSchema(schemas.DIA!);
  it('starts with the required fields and offers the rest', () => {
    const start = emptyValue(form) as Group;
    expect(Object.keys(start)).toEqual(['id', 'registeredName', 'registeredId', 'registeredDate', 'idScheme', 'registerType']);
    expect(fieldsToAdd(form, start).map((f) => f.key)).toEqual(['publicInformation', 'registrar', 'registrationScope']);
  });
  it('never shows fixed values, but fills them in', () => {
    expect(form.fields().map((f) => f.key)).not.toContain('type');
    expect(toCredential(form, { registeredName: 'A' })).toEqual({ type: ['RegisteredIdentity'], registeredName: 'A' });
  });
  it('puts problems next to the right field, in plain words', () => {
    const v = { ...fill(form, false), id: 'not an address', idScheme: { id: 'https://example.com', name: '' } };
    expect(check(schemas.DIA!, credential(schemas.DIA!, toCredential(form, v)))).toEqual({
      'credentialSubject/id': 'This needs to be a full address, starting with something like https:// or did:web:',
      'credentialSubject/idScheme/name': 'This one is needed.',
    });
  });
  it('shows a missing part of a box on that part, not on the box', () => {
    const problems = check(schemas.DIA!, credential(schemas.DIA!, toCredential(form, emptyValue(form))));
    expect(Object.keys(problems)).toEqual(expect.arrayContaining(['credentialSubject/idScheme/id', 'credentialSubject/idScheme/name']));
    expect(problems).not.toHaveProperty('credentialSubject/idScheme');
  });
  it('knows which parts accept new fields', () => {
    expect(form.open).toBe(true);
    expect(form.fields().find((f) => f.key === 'idScheme')!.open).toBe(false);
  });
  it('leaves out an added field that stays empty', () => {
    expect(toCredential(form, { registeredName: 'A', publicInformation: ' ', registrationScope: ['', ''] })).not.toHaveProperty('registrationScope');
  });
});

it('leaves out an added box that has required parts but was never filled in', () => {
  const dfr = readSchema(schemas.DFR!);
  const usage = dfr.fields().find((f) => f.key === 'materialUsage')!;
  expect(toCredential(dfr, { name: 'A', materialUsage: emptyValue(usage) })).not.toHaveProperty('materialUsage');
});

describe('what the wording can set', () => {
  const schema: JsonSchema = {
    properties: {
      credentialSubject: {
        type: 'object',
        required: ['a', 'part'],
        properties: {
          a: { type: 'string' },
          b: { type: 'string' },
          colour: { type: 'string', enum: ['r', 'g'] },
          part: { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uri' }, note: { type: 'string' } } },
          parts: { type: 'array', items: { type: 'object', required: ['id', 'note'], properties: { id: { type: 'string' }, note: { type: 'string' } } } },
          extras: { type: 'object', properties: {}, additionalProperties: true },
          picture: { type: 'string', format: 'byte' },
        },
      },
    },
  };
  it('`order` puts some fields first and leaves the rest as they were', () => {
    expect(readSchema(schema, { '': { order: ['part', 'b'] } }).fields().map((f) => f.key)).toEqual(['part', 'b', 'a', 'colour', 'parts', 'picture']);
  });
  it('`show` opens a field that is not required, and still leaves it out when empty', () => {
    const form = readSchema(schema, { b: { show: true } });
    expect(Object.keys(emptyValue(form) as Group)).toEqual(['a', 'b', 'part']);
    expect(toCredential(form, { a: 'x', b: '' })).toEqual({ a: 'x' });
  });
  it("`auto: 'uuid'` makes a new ID for each part, never asks for it, and does not count as filled in", () => {
    const form = readSchema(schema, { 'parts.id': { auto: 'uuid' } });
    const parts = form.fields().find((f) => f.key === 'parts')!;
    expect(parts.item()!.fields().map((f) => f.key)).toEqual(['note']);
    const one = (emptyValue(parts) as Group[])[0]!;
    const two = (emptyValue(parts) as Group[])[0]!;
    expect(one.id).not.toBe(two.id);
    expect(toCredential(form, { a: 'x', parts: [one] })).toEqual({ a: 'x' });
    expect(toCredential(form, { a: 'x', parts: [{ ...one, note: 'n' }] })).toEqual({ a: 'x', parts: [{ id: one.id, note: 'n' }] });
  });
  it('`pick` puts plain words on the codes of a list in the schema, under headings if it has them', () => {
    const colour = (group?: string) => ({ colour: { pick: [{ label: 'Red', value: 'r', ...(group ? { group } : {}) }, { label: 'Green', value: 'g' }] } });
    const form = readSchema(schema, colour('Warm'));
    expect(form.fields().find((f) => f.key === 'colour')).toMatchObject({ kind: 'pick', choices: ['Red', 'Green'], headings: ['Warm', ''] });
    expect(toCredential(form, { a: 'x', colour: 'Green' })).toEqual({ a: 'x', colour: 'g' });
  });
  it('`another` names the button that adds one more', () => {
    const button = (wording: Wording) => readSchema(schema, wording).fields().find((f) => f.key === 'parts')!.another;
    expect([button({}), button({ parts: { another: 'Add another part' } })]).toEqual(['Add another', 'Add another part']);
  });
  describe('`percent` takes 0 to 100 and keeps a fraction', () => {
    const shares: JsonSchema = {
      properties: {
        credentialSubject: {
          type: 'object',
          properties: {
            share: { type: 'number', minimum: 0, maximum: 1 },
            plain: { type: 'number', maximum: 1 },
            mix: { type: 'array', items: { type: 'object', properties: { share: { type: 'number', minimum: 0, maximum: 1 } } } },
          },
        },
      },
    };
    const form = readSchema(shares, { share: { percent: true }, 'mix.share': { percent: true } });
    const saved = (share: string) => (toCredential(form, { share }) as { share?: unknown } | undefined)?.share;
    const said = (value: Group) => check(shares, { credentialSubject: toCredential(form, value) }, form);
    it('without rounding errors', () => {
      expect(['70', '33.3', '0', '100', '0.1', '7%', ' 12.5 % ', '0.0000001'].map(saved)).toEqual([0.7, 0.333, 0, 1, 0.001, 0.07, 0.125, 1e-9]);
      // Every tenth of a percent comes out as the number anyone would write down.
      for (let i = 0; i <= 1000; i++) expect(String(saved(String(i / 10)))).toBe(String(Number((i / 1000).toFixed(3))));
    });
    it('and gives its limits in percent, wherever it sits', () => {
      expect(said({ share: '101' })).toEqual({ 'credentialSubject/share': "This can't be more than 100%." });
      expect(said({ share: '-1' })).toEqual({ 'credentialSubject/share': "This can't be less than 0%." });
      expect(said({ share: 'most' })).toEqual({ 'credentialSubject/share': 'This needs to be a number.' });
      expect(said({ mix: [{ share: '5' }, { share: '101' }] })).toEqual({ 'credentialSubject/mix/1/share': "This can't be more than 100%." });
    });
    it('and leaves other numbers alone', () => {
      expect(toCredential(form, { plain: '0.7' })).toEqual({ plain: 0.7 });
      expect(said({ plain: '2' })).toEqual({ 'credentialSubject/plain': "This can't be more than 1." });
    });
  });
  it('does not offer a part the schema says nothing about', () => {
    expect(readSchema(schema).fields().map((f) => f.key)).not.toContain('extras');
  });
  it('asks for a file where the schema wants one written out', () => {
    expect(readSchema(schema).fields().find((f) => f.key === 'picture')!.kind).toBe('file');
  });
});

it('points at what else is needed when one field calls for another', () => {
  const form = readSchema(schemas.DPP!);
  const value = fill(form, false);
  const claim = fill(form.fields().find((f) => f.key === 'performanceClaim')!, false)[0];
  const subject = toCredential(form, { ...value, performanceClaim: [{ ...claim, claimedPerformance: [{ measure: { value: '3', unit: 'KGM' } }] }] });
  expect(check(schemas.DPP!, credential(schemas.DPP!, subject))).toEqual({
    'credentialSubject/performanceClaim/0/claimedPerformance/0/metric': 'This one is needed too, to go with what you filled in.',
  });
});

describe('a part that can be one of several kinds', () => {
  const form = readSchema(schemas.DTE!);
  const event = form.item()!;
  const kind = (name: string) => event.options().find((o) => o.key === name)!;
  const issued = (v: Group) => credential(schemas.DTE!, toCredential(form, [v]));
  it('offers the kinds the schema lists, each with its own fields', () => {
    expect(event.kind).toBe('either');
    expect(event.options().map((o) => o.label)).toEqual(['Make event', 'Move event', 'Modify event']);
    expect(kind('MoveEvent').fields().filter((f) => f.required).map((f) => f.key)).toEqual(['id', 'name', 'eventDate', 'activityType', 'movedProduct', 'fromFacility', 'toFacility']);
  });
  it.each(['MakeEvent', 'MoveEvent', 'ModifyEvent'])('%s is valid once filled in, and says which kind it is', (name) => {
    for (const optional of [false, true]) {
      const made = issued({ [name]: fill(kind(name), optional) });
      expect(check(schemas.DTE!, made)).toEqual({});
      expect((made.credentialSubject as any)[0].type).toEqual([name, 'LifecycleEvent']);
    }
  });
  it('only reports problems with the kind that was chosen', () => {
    const { toFacility: _, ...rest } = fill(kind('MoveEvent'), false);
    expect(check(schemas.DTE!, issued({ MoveEvent: rest }))).toEqual({ 'credentialSubject/0/toFacility': 'This one is needed.' });
    expect(check(schemas.DTE!, issued({ MoveEvent: { ...rest, toFacility: { id: 'https://example.com', name: '' } } }))).toEqual({ 'credentialSubject/0/toFacility/name': 'This one is needed.' });
  });
  it('keeps plain answers when the kind is changed, and drops the rest', () => {
    const before: Group = { MakeEvent: { ...(emptyValue(kind('MakeEvent')) as Group), name: 'Spun', eventDate: '2026-12-11T09:00', madeAtFacility: { id: 'x', name: 'y' } } };
    const after = switchTo(event, before, kind('MoveEvent'));
    expect(chosen(event, after)!.key).toBe('MoveEvent');
    expect(after.MoveEvent).toMatchObject({ name: 'Spun', eventDate: '2026-12-11T09:00' });
    expect(after.MoveEvent).not.toHaveProperty('madeAtFacility');
  });
});

it('keeps a time the way it was typed, with its time zone', () => {
  const make = readSchema(schemas.DTE!).item()!.options()[0]!;
  const { eventDate } = toCredential(make, { eventDate: '2026-12-11T09:00' }) as { eventDate: string };
  expect(eventDate).toMatch(/^2026-12-11T09:00:00[+-]\d\d:\d\d$/);
  expect(new Date(eventDate).getTime()).toBe(new Date('2026-12-11T09:00').getTime());
});

it('turns property names into words', () => {
  expect(['registeredName', 'idScheme', 'linkURL', 'plusCode'].map(humanise)).toEqual(['Registered name', 'ID scheme', 'Link URL', 'Plus code']);
});

it('asks for a code where the schema points to a published list', () => {
  // The unit ends up in an address, so an issuer refuses "square metres". An image's type doesn't.
  const part = (list: string): JsonSchema => ({ type: 'string', 'x-external-enumeration': list }) as JsonSchema;
  const schema: JsonSchema = {
    type: 'object',
    properties: { credentialSubject: { type: 'object', properties: { unit: part('https://vocabulary.uncefact.org/UnitMeasureCode#'), mediaType: part('https://mimetype.io/') } } },
  };
  const said = (unit: string) => check(schema, { credentialSubject: { unit, mediaType: 'image/svg+xml; charset=utf-8' } });
  expect(said('KGM')).toEqual({});
  expect(said('square metres')).toEqual({ 'credentialSubject/unit': 'This needs to be a code, with no spaces.' });
  expect(DPP.schema.$defs!.Measure!.properties!.unit).toHaveProperty('x-external-enumeration', 'https://vocabulary.uncefact.org/UnitMeasureCode#');
});
