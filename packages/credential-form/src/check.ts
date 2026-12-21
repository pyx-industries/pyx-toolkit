/** Checks a credential against its schema and explains problems in plain words, next to the field. */
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import formats from 'ajv-formats';
import { fieldAt, type Field, type JsonSchema } from './model.js';

export type Problems = Record<string, string>;

const compiled = new WeakMap<object, ValidateFunction>();

/** Compiles a schema once. For a part of one, `root` is where its definitions are. */
function validator(schema: JsonSchema, root = schema): ValidateFunction {
  let v = compiled.get(schema);
  if (!v) {
    const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });
    (formats as unknown as (a: Ajv2020) => void)(ajv);
    // A code from a published list, such as a unit. Where the list's address ends in #, the code becomes the
    // end of that address, and an issuer refuses the credential if it has a space or something else an address can't have.
    ajv.addKeyword({ keyword: 'x-external-enumeration', type: 'string', validate: (list: string, code: string) => !list.endsWith('#') || /^[^\s<>"{}|\\^`]+$/.test(code) });
    v = ajv.compile(root.$defs ? { ...schema, $defs: root.$defs } : schema);
    compiled.set(schema, v);
  }
  return v;
}

/**
 * Problems by where they are, e.g. `credentialSubject/idScheme/name`.
 * An empty result means the credential is valid. With the form it came from, limits
 * are given the way they're typed there: 100 for a percentage, not 1.
 */
export function check(schema: JsonSchema, credential: unknown, form?: Field): Problems {
  return problemsIn(validator(schema), schema, credential, (at) => form !== undefined && fieldAt(form, at.split('/').slice(1))?.percent === true);
}

function problemsIn(v: ValidateFunction, root: JsonSchema, data: unknown, isPercent: (at: string) => boolean): Problems {
  if (v(data)) return {};
  const out: Problems = {};
  const errors = v.errors ?? [];
  // Where one of several kinds has to fit, the schema complains about all of them.
  // Only the one it was meant to be matters, so check against that one alone.
  const forks = errors.filter((e) => e.keyword === 'oneOf');
  const inAFork = (e: ErrorObject) => forks.some((f) => e.instancePath.startsWith(`${f.instancePath}/`) || (e.keyword !== 'oneOf' && e.instancePath === f.instancePath));
  for (const e of errors) {
    if (inAFork(e)) continue;
    const base = e.instancePath.replace(/^\//, '');
    if (e.keyword === 'oneOf') {
      const kind = (e.schema as JsonSchema[]).find((k) => isMeantToBe(follow(k, root), e.data));
      const inside = kind ? problemsIn(validator(kind, root), root, e.data, (at) => isPercent(join(base, at))) : { '': 'Choose one of these first.' };
      for (const [at, problem] of Object.entries(Object.keys(inside).length ? inside : { '': explain(e) })) out[join(base, at)] ??= problem;
    } else {
      const missing = e.keyword === 'required' || e.keyword === 'dependentRequired';
      out[missing ? join(base, (e.params as { missingProperty: string }).missingProperty) : base] ??= explain(e, isPercent(base));
    }
  }
  return out;
}

const follow = (s: JsonSchema, root: JsonSchema): JsonSchema => (s.$ref ? follow(root.$defs![s.$ref.replace('#/$defs/', '')]!, root) : s);

/** Whether something carries the values this kind fixes, such as its `type`. */
const isMeantToBe = (kind: JsonSchema, data: unknown) =>
  Object.entries(kind.properties ?? {})
    .filter(([, p]) => p.readOnly && p.default !== undefined)
    .every(([k, p]) => JSON.stringify((data as Record<string, unknown> | null)?.[k]) === JSON.stringify(p.default));

const join = (a: string, b: string) => [a, b].filter(Boolean).join('/');

function explain(e: ErrorObject, percent = false): string {
  const p = e.params as Record<string, unknown>;
  const limit = percent ? `${Number(p.limit) * 100}%` : String(p.limit);
  if (e.keyword === 'required') return 'This one is needed.';
  if (e.keyword === 'dependentRequired') return 'This one is needed too, to go with what you filled in.';
  if (e.keyword === 'format') {
    if (p.format === 'uri') return 'This needs to be a full address, starting with something like https:// or did:web:';
    if (p.format === 'date' || p.format === 'date-time') return "This isn't a date.";
  }
  if (e.keyword === 'type' && p.type === 'integer') return 'This needs to be a whole number.';
  if (e.keyword === 'type') return p.type === 'number' ? 'This needs to be a number.' : `This should be ${String(p.type)}.`;
  if (e.keyword === 'maximum') return `This can't be more than ${limit}.`;
  if (e.keyword === 'minimum') return `This can't be less than ${limit}.`;
  if (e.keyword === 'minItems') return 'Add at least one.';
  if (e.keyword === 'x-external-enumeration') return 'This needs to be a code, with no spaces.';
  if (e.keyword === 'enum') return 'Pick one from the list.';
  if (e.keyword === 'additionalProperties') return `"${String(p.additionalProperty)}" can't be added here.`;
  return `This ${e.message ?? "isn't right"}.`;
}
