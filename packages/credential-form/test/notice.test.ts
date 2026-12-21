// @vitest-environment jsdom
import Handlebars from 'handlebars';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withNotice } from '../src/index.js';
import { TYPES } from '../src/types/index.js';

const credential = { name: 'Secret', issuer: {}, credentialSubject: {} };
const page = (html: string) => new DOMParser().parseFromString(Handlebars.compile(html)(credential), 'text/html');

describe.each(Object.entries(TYPES))('a notice on the %s template', (_key, type) => {
  const template = readFileSync(`${import.meta.dirname}/../assets/render-templates/${type.templateFile}`, 'utf8');

  it('is off unless the app asks for one', () => {
    expect(page(template).querySelector('.notice')).toBeNull();
    expect(Handlebars.compile(template)(credential)).not.toContain('notice');
    expect(withNotice(template, '')).toBe(template);
    expect(withNotice(template, ' \n')).toBe(template);
  });
  it('is in the file itself, above the content, and changes nothing else', () => {
    const doc = page(withNotice(template, 'For training only.'));
    const notice = doc.querySelector('.notice')!;
    expect(notice.textContent).toBe('For training only.');
    expect(notice.previousElementSibling!.tagName).toBe('HEADER');
    expect(notice.nextElementSibling!.className).toBe('content');
    notice.remove();
    expect(doc.body.textContent!.replace(/\s+/g, ' ')).toBe(page(template).body.textContent!.replace(/\s+/g, ' '));
  });
  it('shows HTML, Handlebars and other odd text as it was written', () => {
    const text = `<script>alert(1)</script> <b>"bold"</b> & 'so on' &amp; {{name}} {{{name}}} $& $1 \\{{name}}`;
    const doc = page(withNotice(template, text));
    const notice = doc.querySelector('.notice')!;
    expect(notice.textContent).toBe(text);
    expect(notice.children).toHaveLength(0);
    expect(doc.querySelector('script')).toBeNull();
  });
});

it("says so when a template has no place for one", () => {
  expect(() => withNotice('<p>My own</p>', 'Hello')).toThrow('{{!-- notice --}}');
});
