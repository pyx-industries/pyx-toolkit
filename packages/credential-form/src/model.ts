/**
 * Reads a UNTP JSON Schema and describes the form it needs.
 *
 * The schema is the only source of truth: which fields exist, which are
 * required, what type each one is and which parts accept extra fields. Adding
 * a credential type should mean adding its schema and its wording, not a form.
 */
export type JsonSchema = {
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  type?: string;
  format?: string;
  enum?: unknown[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  oneOf?: JsonSchema[];
  minimum?: number;
  maximum?: number;
  default?: unknown;
  readOnly?: boolean;
  description?: string;
  example?: unknown;
  additionalProperties?: boolean | JsonSchema;
};

export type Kind = 'text' | 'url' | 'date' | 'datetime' | 'number' | 'yesno' | 'choice' | 'pick' | 'file' | 'group' | 'list' | 'either';

export interface Field {
  /** Property name in the credential. */
  key: string;
  /** Where it sits in the subject, e.g. `idScheme.name`. List items add nothing. */
  path: string;
  label: string;
  help: string;
  example: string;
  required: boolean;
  kind: Kind;
  choices: string[];
  /** For a pick: what each choice puts in the credential, in the same order. */
  values: unknown[];
  /** For a pick: the heading each choice sits under, in the same order. Empty when it has none. */
  headings: string[];
  /** For a number: typed as a percentage, kept as a fraction. */
  percent: boolean;
  /** For a list: what its button for one more says. */
  another: string;
  /** Opens with the form even though the schema doesn't need it. */
  shown: boolean;
  /** For a group: its fields. A function, because some UNTP types nest inside themselves. */
  fields: () => Field[];
  /**
   * For an either: the kinds to choose between, each a group. Its value holds only the one that was
   * chosen, under that kind's key. The credential gets what's inside it.
   */
  options: () => Field[];
  /** For a list: what each entry looks like. */
  item: () => Field | null;
  /** For a group: values the schema fixes, such as `type`. Filled in, never shown. */
  fixed: Record<string, unknown>;
  /** For a group: the parts the form makes an ID for. Filled in, never shown. */
  ids: string[];
  /** For a group: the schema lets people add fields of their own here. */
  open: boolean;
}

/**
 * Better words than the schema's own, by path. More things can be set:
 * - `pick`: a list to choose from, for parts nobody should have to type, such
 *   as a country or a product code. Each choice fills in the whole part. A
 *   `group` puts choices under a heading, for long lists.
 * - `auto`: the app fills this in, so the form doesn't ask. With `'uuid'` the
 *   form fills it itself, with a new ID each time the part is added.
 * - `show`: open this one from the start, even though it isn't required.
 * - `percent`: for a fraction from 0 to 1. People type 70 and the credential gets 0.7.
 * - `another`: for a list, what its button for one more says.
 * - `order`: for a group, which fields come first. The rest keep the schema's order.
 */
export interface Words {
  label?: string;
  help?: string;
  example?: string;
  pick?: readonly { label: string; value: unknown; group?: string }[];
  auto?: boolean | 'uuid';
  show?: boolean;
  percent?: boolean;
  another?: string;
  order?: readonly string[];
}
export type Wording = Record<string, Words>;

const FORMATS: Record<string, Kind> = { uri: 'url', date: 'date', 'date-time': 'datetime', byte: 'file' };

export function readSchema(root: JsonSchema, wording: Wording = {}, part = 'credentialSubject'): Field {
  const start = root.properties?.[part];
  if (!start) throw new Error(`The schema has no "${part}"`);

  const follow = (s: JsonSchema): JsonSchema => {
    if (!s.$ref) return s;
    const name = s.$ref.replace('#/$defs/', '');
    const target = root.$defs?.[name];
    if (!target) throw new Error(`The schema points to "${s.$ref}", which isn't there`);
    const { $ref: _, ...own } = s; // a description next to a $ref is about this use of it
    return follow({ ...target, ...own });
  };

  const field = (key: string, path: string, raw: JsonSchema, required: boolean): Field => {
    const s = follow(raw);
    const words = wording[path] ?? {};
    const props = Object.entries(s.properties ?? {});
    const isFixed = (p: JsonSchema) => p.readOnly === true && p.default !== undefined;
    const at = (k: string) => (path ? `${path}.${k}` : k);
    const place = (k: string) => {
      const i = (words.order ?? []).indexOf(k);
      return i < 0 ? props.length : i;
    };
    return {
      key,
      path,
      required,
      kind: words.pick && s.type !== 'array' ? 'pick' : kindOf(s),
      label: words.label ?? humanise(key),
      help: words.help ?? (s.description ?? '').trim(),
      example: words.example ?? (s.example === undefined ? '' : String(s.example)),
      choices: words.pick?.map((p) => p.label) ?? (s.enum ?? []).map(String),
      values: words.pick?.map((p) => p.value) ?? [],
      headings: words.pick?.map((p) => p.group ?? '') ?? [],
      shown: words.show === true,
      percent: words.percent === true,
      another: words.another ?? 'Add another',
      open: s.additionalProperties === true,
      fixed: Object.fromEntries(props.filter(([, p]) => isFixed(p)).map(([k, p]) => [k, p.default])),
      ids: props.filter(([k]) => wording[at(k)]?.auto === 'uuid').map(([k]) => k),
      fields: () =>
        props
          .filter(([k, p]) => !isFixed(p) && !isBare(follow(p)) && !wording[at(k)]?.auto)
          .sort(([a], [b]) => place(a) - place(b))
          .map(([k, p]) => field(k, at(k), p, (s.required ?? []).includes(k))),
      options: () => (s.oneOf ?? []).map((o, i) => {
        const name = o.$ref?.split('/').pop() ?? `option${i + 1}`;
        return field(name, at(name), o, true);
      }),
      item: () => (s.items ? field(key, path, s.items, true) : null),
    };
  };
  return field(part, '', start, true);
}

/** A part the schema says nothing about, kept for extensions. There's nothing to ask. */
const isBare = (s: JsonSchema) => s.type === 'object' && !s.oneOf && Object.keys(s.properties ?? {}).length === 0;

function kindOf(s: JsonSchema): Kind {
  if (s.enum) return 'choice';
  if (s.oneOf && !s.properties) return 'either';
  if (s.properties) return 'group';
  if (s.type === 'array') return 'list';
  if (s.type === 'number' || s.type === 'integer') return 'number';
  if (s.type === 'boolean') return 'yesno';
  return (s.format && FORMATS[s.format]) || 'text';
}

/** `registeredName` -> "Registered name", `idScheme` -> "ID scheme". */
export function humanise(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const tidy = words.replace(/\b(id|uri|url|did)\b/g, (w) => w.toUpperCase());
  return tidy.charAt(0).toUpperCase() + tidy.slice(1);
}

export type Value = string | boolean | Value[] | { [key: string]: Value };
export type Group = { [key: string]: Value };

/** What a field holds before anyone types: a group opens with its required fields, and any the wording wants shown. */
export function emptyValue(f: Field): Value {
  if (f.kind === 'group') {
    return Object.fromEntries([
      ...f.ids.map((k) => [k, `urn:uuid:${crypto.randomUUID()}`]),
      ...f.fields().filter((c) => c.required || c.shown).map((c) => [c.key, emptyValue(c)]),
    ]);
  }
  if (f.kind === 'list') {
    const item = f.item();
    return item ? [emptyValue(item)] : [];
  }
  if (f.kind === 'either') return {};
  return '';
}

/** The kind that was chosen, if one was. */
export const chosen = (f: Field, value: Group): Field | undefined => f.options().find((o) => o.key in value);

/** Changes to another kind. Plain answers that both kinds ask for, such as a name or a date, are kept. */
export function switchTo(f: Field, value: Group, next: Field): Group {
  const before = chosen(f, value);
  const old = before ? (value[before.key] as Group) : {};
  const kept = next.fields().filter((c) => c.key in old && ['text', 'date', 'datetime'].includes(c.kind));
  return { [next.key]: { ...(emptyValue(next) as Group), ...Object.fromEntries(kept.map((c) => [c.key, old[c.key]!])) } };
}

/** Optional fields that haven't been added yet. */
export const fieldsToAdd = (f: Field, value: Group): Field[] => f.fields().filter((c) => !(c.key in value));

/** Whether anything has been typed anywhere inside. An ID the form made doesn't count. */
function hasContent(f: Field, v: Value): boolean {
  if (f.kind === 'group') return f.fields().some((c) => c.key in (v as Group) && hasContent(c, (v as Group)[c.key]!));
  if (f.kind === 'list') return (v as Value[]).some((x) => hasContent(f.item()!, x));
  if (f.kind === 'either') {
    const o = chosen(f, v as Group);
    return o !== undefined && hasContent(o, (v as Group)[o.key]!);
  }
  return typeof v === 'boolean' || String(v).trim() !== '';
}

/**
 * Turns what was typed into what goes in the credential: numbers become
 * numbers, fixed values are filled in and empty boxes are left out.
 */
export function toCredential(f: Field, value: Value | undefined): unknown {
  if (value === undefined) return undefined;
  // Something added and then left empty is left out, even if it has required parts.
  if (!f.required && !hasContent(f, value)) return undefined;
  if (f.kind === 'group') {
    const v = value as Group;
    const filled = f
      .fields()
      .map((c) => [c.key, toCredential(c, v[c.key])] as const)
      .filter(([, x]) => x !== undefined);
    // A required group stays even when it's empty: some are allowed to be (a
    // facility's location), and for the rest the problem then shows on the
    // missing field itself, not on the whole box.
    return filled.length || f.required ? { ...f.fixed, ...Object.fromEntries([...f.ids.filter((k) => k in v).map((k) => [k, v[k]]), ...filled]) } : undefined;
  }
  if (f.kind === 'list') {
    const item = f.item();
    if (!item) return undefined;
    const entries = (value as Value[]).filter((x) => f.required || hasContent(item, x));
    const all = entries.map((x) => toCredential(item, x)).filter((x) => x !== undefined);
    return all.length ? all : undefined;
  }
  if (f.kind === 'either') {
    const o = chosen(f, value as Group);
    return o ? toCredential(o, (value as Group)[o.key]) : {};
  }
  if (f.kind === 'yesno') return value === '' ? undefined : value === true || value === 'yes';
  const text = String(value).trim();
  if (!text) return undefined;
  if (f.kind === 'pick') return f.values[f.choices.indexOf(text)];
  if (f.kind === 'number') {
    const n = Number(f.percent ? text.replace(/\s*%$/, '') : text);
    return Number.isNaN(n) ? text : f.percent ? hundredth(n) : n;
  }
  if (f.kind === 'datetime') {
    const d = new Date(text);
    return Number.isNaN(d.getTime()) ? text : withOffset(d);
  }
  return text;
}

/** Moves the decimal point instead of dividing, because 33.3 / 100 comes out as 0.33299999999999996. */
function hundredth(n: number): number {
  const [digits, power = '0'] = String(n).split('e');
  return Number(`${digits}e${Number(power) - 2}`);
}

/** The field at a place in the credential, such as `materialProvenance/0/massFraction`. */
export function fieldAt(f: Field, at: string[]): Field | undefined {
  if (at.length === 0) return f;
  if (f.kind === 'list') return f.item() ? fieldAt(f.item()!, at.slice(1)) : undefined;
  if (f.kind === 'either') return f.options().map((o) => fieldAt(o, at)).find(Boolean);
  const next = f.kind === 'group' ? f.fields().find((c) => c.key === at[0]) : undefined;
  return next && fieldAt(next, at.slice(1));
}

/** The time as it was typed, plus how far that clock is from UTC: 2026-12-11T09:00:00+11:00. */
function withOffset(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const ahead = -d.getTimezoneOffset();
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const time = [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(':');
  return `${day}T${time}${ahead < 0 ? '-' : '+'}${two(Math.floor(Math.abs(ahead) / 60))}:${two(Math.abs(ahead) % 60)}`;
}
