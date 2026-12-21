/**
 * Puts a notice at the top of a display template, such as "For training only". Host what this gives back, and
 * make the credential's fingerprint from it, so the notice can't be taken off without anyone seeing.
 *
 * The text is shown as it is: HTML and Handlebars in it do nothing. An empty text changes nothing.
 */
export function withNotice(template: string, text: string): string {
  if (!text.trim()) return template;
  if (!template.includes(PLACE)) throw new Error(`The template has no ${PLACE} to put the notice at.`);
  const safe = text.trim().replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`);
  return template.replace(PLACE, () => `<p class="notice" role="note" style="${LOOK}">${safe}</p>`);
}

const PLACE = '{{!-- notice --}}';
const LOOK = 'margin: 0; padding: 0.9rem 1.5rem; background: #fff6e0; border-bottom: 1px solid #e3cf85; color: #5c4600; font-size: 0.85rem; line-height: 1.45;';
