import { emptyValue, type Field } from '@pyx-industries/credential-form';

/** The required fields, filled in with something that fits. */
export function fill(f: Field): any {
  if (f.kind === 'group') return { ...(emptyValue(f) as object), ...Object.fromEntries(f.fields().filter((c) => c.required).map((c) => [c.key, fill(c)])) };
  if (f.kind === 'either') return { [f.options()[0]!.key]: fill(f.options()[0]!) };
  if (f.kind === 'list') return [fill(f.item()!)];
  if (f.choices.length) return f.choices[0];
  return { url: 'https://example.com/x', date: '2026-01-31', datetime: '2026-01-31T09:00', number: '1', yesno: 'yes' }[f.kind as string] ?? 'Example';
}
