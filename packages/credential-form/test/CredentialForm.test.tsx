// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CredentialForm } from '../src/CredentialForm.js';
import { emptyValue, readSchema, toCredential, type Field, type Problems, type Value } from '../src/index.js';
import { TYPES, type CredentialType } from '../src/types/index.js';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let page: HTMLElement;
let subject: any;

beforeEach(() => {
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

function Page({ form, problems }: { form: Field; problems: Problems }) {
  const [value, setValue] = useState<Value>(() => emptyValue(form));
  subject = toCredential(form, value);
  return <CredentialForm field={form} value={value} problems={problems} onChange={setValue} />;
}
const open = (type: CredentialType, problems: Problems = {}) => act(() => root.render(<Page form={readSchema(type.schema, type.wording)} problems={problems} />));

/** The things a person would look for, by the words they read. */
const button = (name: string, where: Element = page) => [...where.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') ?? b.querySelector('strong')?.textContent ?? b.textContent) === name).at(-1)!;
const input = (label: string) => [...page.querySelectorAll('label')].find((l) => l.textContent === label)!.control as HTMLInputElement;
const labels = () => [...page.querySelectorAll('.cf-label label, legend')].map((l) => l.textContent);
const press = (name: string) => act(() => button(name).click());
const type = (label: string, text: string) =>
  act(() => {
    const el = input(label);
    // React listens to the element's own setter, so use the one underneath.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, text);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });

describe('the form on the page', () => {
  it.each(Object.entries(TYPES))('%s: opens with everything it needs, and labels each box', (_key, t) => {
    open(t);
    const form = readSchema(t.schema, t.wording);
    if (form.kind === 'list') return expect(page.querySelectorAll('input[type=radio]')).toHaveLength(3);
    for (const f of form.fields().filter((x) => x.required)) expect(labels()).toContain(f.label);
    for (const el of page.querySelectorAll<HTMLInputElement>('input, select')) expect(el.labels?.length || el.getAttribute('aria-label')).toBeTruthy();
  });
  it('puts what was typed in the credential', () => {
    open(TYPES.dia);
    type('Registered name', 'Example Farm Co');
    type('What the register lists', 'business');
    expect(subject).toMatchObject({ registeredName: 'Example Farm Co', registerType: 'business' });
  });
  it('adds a field from the list, and takes it away again', () => {
    open(TYPES.dia);
    expect(labels()).not.toContain('Public page');
    press('Add a field');
    press('Public page');
    type('Public page', 'https://example.com/1');
    expect(subject.publicInformation).toBe('https://example.com/1');
    press('Remove Public page');
    expect(subject).not.toHaveProperty('publicInformation');
    expect(labels()).not.toContain('Public page');
  });
  it('shows a short list as buttons that can be pressed and released', () => {
    const pick = ['Farming', 'Spinning'].map((name) => ({ label: name, value: { code: name.toUpperCase(), name, schemeId: 'https://example.com/lists/activities', schemeName: 'Example list' } }));
    open({ ...TYPES.dfr, wording: { ...TYPES.dfr.wording, processCategory: { pick } } });
    press('Farming');
    press('Spinning');
    press('Farming');
    expect(button('Spinning').getAttribute('aria-pressed')).toBe('true');
    expect(subject.processCategory.map((p: any) => p.code)).toEqual(['SPINNING']);
  });
  it('asks which kind first, then for that kind only', () => {
    open(TYPES.dte);
    act(() => page.querySelectorAll<HTMLInputElement>('input[type=radio]')[1]!.click());
    expect(labels()).toEqual(expect.arrayContaining(['From', 'To', 'What was moved']));
    expect(labels()).not.toContain('What went in');
    press('Add another event');
    expect(page.querySelectorAll('input[type=radio]')).toHaveLength(6);
  });
  it('puts a problem on its own field, and opens a field that turns out to be needed', () => {
    open(TYPES.dia, { 'credentialSubject/registeredName': 'This one is needed.', 'credentialSubject/publicInformation': 'This one is needed too.' });
    const name = input('Registered name');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(name.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)!.textContent)).toContain('This one is needed.');
    expect(labels()).toContain('Public page');
    expect(input('Registration number').hasAttribute('aria-invalid')).toBe(false);
  });
});
