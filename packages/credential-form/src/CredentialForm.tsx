import { useId, useState } from 'react';
import { chosen, emptyValue, fieldsToAdd, switchTo, type Field, type Group, type Value } from './model.js';
import type { Problems } from './check.js';

interface Props {
  field: Field;
  value: Value;
  /** Where this sits in the credential, to match it with its problem. */
  at?: string;
  problems?: Problems;
  onChange: (next: Value) => void;
}

/** The whole form for one part of a credential, whether that's a group, a list or a choice of kinds. */
export function CredentialForm({ field, value, at = 'credentialSubject', problems = {}, onChange }: Props) {
  const all = { field, at, problems, onChange };
  if (field.kind === 'list') return <List {...all} value={value as Value[]} />;
  if (field.kind === 'either') return <Either {...all} value={value as Group} />;
  return <GroupFields {...all} value={value} />;
}

/** A group: its required fields, anything added, then "Add a field". */
function GroupFields({ field, value, at, problems, onChange }: Required<Props>) {
  const v = value as Group;
  // Something left out can turn out to be needed by what was filled in. Then it shows up with its problem.
  const shown = field.fields().filter((f) => f.key in v || `${at}/${f.key}` in problems);
  // Required first, then the added ones in the order the schema lists them.
  const ordered = [...shown.filter((f) => f.required), ...shown.filter((f) => !f.required)];
  const set = (key: string, next: Value) => onChange({ ...v, [key]: next });
  const remove = (key: string) => {
    const { [key]: _, ...rest } = v;
    onChange(rest);
  };
  return (
    <div className="cf-group">
      {ordered.map((f) => (
        <Row
          key={f.key}
          field={f}
          value={v[f.key] ?? emptyValue(f)}
          at={`${at}/${f.key}`}
          problems={problems}
          onChange={(next) => set(f.key, next)}
          onRemove={f.required ? undefined : () => remove(f.key)}
        />
      ))}
      <AddField options={fieldsToAdd(field, v).filter((f) => !shown.some((s) => s.key === f.key))} onAdd={(f) => set(f.key, emptyValue(f))} />
    </div>
  );
}

function Row({ field, value, at, problems, onChange, onRemove }: Required<Pick<Props, 'field' | 'value' | 'at' | 'problems' | 'onChange'>> & { onRemove: (() => void) | undefined }) {
  const id = useId();
  const problem = problems[at];
  const removeButton = onRemove && (
    <button type="button" className="cf-remove" onClick={onRemove} aria-label={`Remove ${field.label}`}>
      Remove
    </button>
  );

  if (field.kind === 'group' || field.kind === 'list' || field.kind === 'either') {
    return (
      <fieldset className="cf-box" data-added={onRemove ? '' : undefined}>
        <legend>{field.label}</legend>
        {removeButton}
        {field.help && <p className="cf-help">{field.help}</p>}
        {problem && <p className="cf-problem" role="alert">{problem}</p>}
        {isShortPick(field) ? (
          <Buttons field={field} value={value as Value[]} onChange={onChange} />
        ) : (
          <CredentialForm field={field} value={value} at={at} problems={problems} onChange={onChange} />
        )}
      </fieldset>
    );
  }
  return (
    <div className="cf-row" data-kind={field.kind} data-long={isLong(field) ? '' : undefined} data-added={onRemove ? '' : undefined}>
      <div className="cf-label">
        <label htmlFor={id}>{field.label}</label>
        {removeButton}
      </div>
      <Input id={id} field={field} value={value} problem={problem} onChange={onChange} />
      {problem && <p className="cf-problem" id={`${id}-problem`} role="alert">{problem}</p>}
      {field.help && <p className="cf-help" id={`${id}-help`}>{field.help}</p>}
    </div>
  );
}

/** Whether more than a few of the choices are too long to read in half the width. */
const isLong = (f: Field) => f.choices.filter((c) => c.length > 24).length > f.choices.length / 10;

/** A short list where several can be picked shows every choice at once. */
const isShortPick = (f: Field) => f.item()?.kind === 'pick' && f.item()!.choices.length <= 12;

function Buttons({ field, value, onChange }: { field: Field; value: Value[]; onChange: (next: Value) => void }) {
  const picked = value.filter((v) => v !== '');
  return (
    <div className="cf-buttons">
      {field.item()!.choices.map((c) => {
        const on = picked.includes(c);
        return (
          <button key={c} type="button" aria-pressed={on} onClick={() => onChange(on ? picked.filter((v) => v !== c) : [...picked, c])}>
            {c}
          </button>
        );
      })}
    </div>
  );
}

/** One of several kinds: choose which, then fill it in. */
function Either({ field, value, at, problems, onChange }: Omit<Required<Props>, 'value'> & { value: Group }) {
  const name = useId();
  const kind = chosen(field, value);
  const problem = problems[at];
  return (
    <>
      <div className="cf-kinds" role="radiogroup" aria-label={field.label}>
        {field.options().map((o) => (
          <label key={o.key}>
            <input type="radio" name={name} checked={o.key === kind?.key} aria-invalid={problem ? true : undefined} onChange={() => onChange(switchTo(field, value, o))} />
            <span><strong>{o.label}</strong>{o.help}</span>
          </label>
        ))}
      </div>
      {problem && <p className="cf-problem" role="alert">{problem}</p>}
      {kind && <CredentialForm key={kind.key} field={kind} value={value[kind.key]!} at={at} problems={problems} onChange={(next) => onChange({ [kind.key]: next })} />}
    </>
  );
}

function List({ field, value, at, problems, onChange }: Omit<Required<Props>, 'value'> & { value: Value[] }) {
  const item = field.item();
  if (!item) return null;
  const put = (i: number, next: Value) => onChange(value.map((x, n) => (n === i ? next : x)));
  return (
    <div className="cf-list">
      {value.map((x, i) => {
        const where = `${at}/${i}`;
        return (
          <div className="cf-item" key={i}>
            <div className="cf-item-body">
              {item.kind === 'either' && <p className="cf-question">{item.label}</p>}
              {item.kind === 'group' || item.kind === 'either' ? (
                <CredentialForm field={item} value={x} at={where} problems={problems} onChange={(n) => put(i, n)} />
              ) : (
                <>
                  <Input id={undefined} name={`${field.label} ${i + 1}`} field={item} value={x} problem={problems[where]} onChange={(n) => put(i, n)} />
                  {problems[where] && <p className="cf-problem" role="alert">{problems[where]}</p>}
                </>
              )}
            </div>
            {value.length > 1 && (
              <button type="button" className="cf-remove" onClick={() => onChange(value.filter((_, n) => n !== i))} aria-label={`Remove ${field.label} ${i + 1}`}>
                Remove
              </button>
            )}
          </div>
        );
      })}
      <button type="button" className="cf-more" onClick={() => onChange([...value, emptyValue(item)])}>
        {field.another}
      </button>
    </div>
  );
}

function Input({ id, name, field, value, problem, onChange }: { id: string | undefined; name?: string; field: Field; value: Value; problem: string | undefined; onChange: (v: Value) => void }) {
  const common = {
    id,
    'aria-label': name,
    'aria-invalid': problem ? true : undefined,
    'aria-describedby': id ? [problem && `${id}-problem`, field.help && `${id}-help`].filter(Boolean).join(' ') || undefined : undefined,
    className: 'cf-input',
  };
  const text = value === true ? 'yes' : value === false ? 'no' : String(value);
  if (field.kind === 'choice' || field.kind === 'pick' || field.kind === 'yesno') {
    const options = field.kind === 'yesno' ? ['yes', 'no'] : field.choices;
    return (
      <select {...common} value={text} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose one</option>
        {underHeadings(options, field.headings).map(([heading, some]) =>
          heading ? <optgroup key={heading} label={heading}>{some.map(option)}</optgroup> : some.map(option),
        )}
      </select>
    );
  }
  if (field.kind === 'file') {
    return <input {...common} type="file" onChange={async (e) => onChange(await base64(e.target.files?.[0]))} />;
  }
  if (field.percent) {
    return (
      <span className="cf-percent">
        <input {...common} inputMode="decimal" placeholder={field.example} value={text} onChange={(e) => onChange(e.target.value)} />
        <span aria-hidden="true">%</span>
      </span>
    );
  }
  const type = { date: 'date', datetime: 'datetime-local' }[field.kind as string] ?? 'text';
  return (
    <input
      {...common}
      type={type}
      inputMode={field.kind === 'number' ? 'decimal' : field.kind === 'url' ? 'url' : undefined}
      placeholder={type === 'text' ? field.example : undefined}
      value={text}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

const option = (o: string) => <option key={o} value={o}>{o.charAt(0).toUpperCase() + o.slice(1)}</option>;

/** Choices that follow each other under the same heading, together. */
function underHeadings(options: string[], headings: string[]): [string, string[]][] {
  const out: [string, string[]][] = [];
  options.forEach((o, i) => {
    const heading = headings[i] ?? '';
    if (out.at(-1)?.[0] === heading) out.at(-1)![1].push(o);
    else out.push([heading, [o]]);
  });
  return out;
}

async function base64(file: File | undefined): Promise<string> {
  if (!file) return '';
  let bytes = '';
  for (const b of new Uint8Array(await file.arrayBuffer())) bytes += String.fromCharCode(b);
  return btoa(bytes);
}

function AddField({ options, onAdd }: { options: Field[]; onAdd: (f: Field) => void }) {
  const [open, setOpen] = useState(false);
  if (options.length === 0) return null;
  return (
    <div className="cf-add">
      <button type="button" className="cf-add-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close' : 'Add a field'}
      </button>
      {open && (
        <ul className="cf-options">
          {options.map((f) => (
            <li key={f.key}>
              <button type="button" onClick={() => { onAdd(f); setOpen(false); }}>
                <strong>{f.label}</strong>
                {f.help && <span>{f.help}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
