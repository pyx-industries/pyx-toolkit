import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { buildCredential, check, emptyValue, readSchema, toCredential, type Problems, type Value } from '@pyx-industries/credential-form';
import { CredentialForm } from '@pyx-industries/credential-form/react';
import { isTypeKey, TYPES, withAuto } from '../src/types.js';
import { Viewer } from './Viewer.js';
import '@pyx-industries/credential-form/form.css';
import './style.css';

const asked = new URLSearchParams(location.search).get('type');
const key = isTypeKey(asked) ? asked : 'dpp';
const type = TYPES[key];
const form = readSchema(type.schema, type.wording);
type Issued = { credential: unknown; mock: boolean; storageUri: string };

function App() {
  const [issuer, setIssuer] = useState({ id: '', name: '', mock: true });
  const [value, setValue] = useState<Value>(() => emptyValue(form));
  const [name, setName] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [issued, setIssued] = useState<Issued | null>(null);

  useEffect(() => {
    fetch('/api/issuer').then((r) => r.json()).then(setIssuer, () => setFailed("Couldn't reach the server. Reload the page to try again."));
  }, []);

  const draft = useMemo(
    () => buildCredential({ schema: type.schema, id: 'urn:uuid:preview', name: name || type.title, issuer: { id: issuer.id, name: issuer.name }, subject: withAuto(key, toCredential(form, value), location.origin, 'made-when-issued') }),
    [value, name, issuer],
  );
  // Nobody wants to be told off for a form they haven't finished, so problems
  // wait for the first try and then keep up as they're fixed.
  useEffect(() => {
    if (tried) setProblems(check(type.schema, draft, form));
  }, [tried, draft]);

  async function issue() {
    setTried(true);
    setFailed('');
    const found = check(type.schema, draft, form);
    setProblems(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/credentials', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: key, name, subject: toCredential(form, value) }) });
      const made = await r.json();
      if (!r.ok) {
        if (made.problems) setProblems(made.problems);
        setFailed(made.message ?? "It wasn't issued. Check the fields marked above.");
        return;
      }
      const signed = await fetch(`/api/credentials/${made.id}`);
      if (!signed.ok) {
        setFailed(`It was issued, but couldn't be loaded. ${(await signed.json()).message}`);
        return;
      }
      setIssued(await signed.json());
      window.scrollTo(0, 0);
    } catch {
      setFailed("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function another() {
    setIssued(null);
    setValue(emptyValue(form));
    setName('');
    setTried(false);
    setProblems({});
  }

  const count = Object.keys(problems).length;
  return (
    <>
      <header className="top">
        <b>Credential form example</b>
        <nav aria-label="Credential type">{Object.entries(TYPES).map(([k, t]) => <a key={k} href={`?type=${k}`} aria-current={k === key ? 'page' : undefined}>{t.title.replace('Digital ', '')}</a>)}</nav>
      </header>
      {issuer.mock && <p className="mock"><strong>Test issuer.</strong> A mock signs what you make here, so none of it is a real credential.</p>}
      {issued ? (
        <main className="done">
          <h1>Issued</h1>
          <p className="badge">{issued.mock ? 'Test signature from a mock issuer' : "Signed. This page doesn't check the signature."}</p>
          <p className="actions">
            <a className="button quiet" href={issued.storageUri} target="_blank" rel="noreferrer">See the signed file</a>
            <button type="button" className="button quiet" onClick={another}>Issue another</button>
          </p>
          <Viewer credential={issued.credential} template={type.templateFile} title="The issued credential" />
        </main>
      ) : (
        <main className="split">
          <section>
            <h1>Issue a {type.title}</h1>
            <p className="lead">{type.about}</p>
            <p className="issuer">Issued by <strong>{issuer.name}</strong></p>
            <div className="cf-row">
              <div className="cf-label"><label htmlFor="cred-name">Name of this credential</label></div>
              <input id="cred-name" className="cf-input" value={name} placeholder={type.title} onChange={(e) => setName(e.target.value)} />
            </div>
            <CredentialForm field={form} value={value} problems={problems} onChange={setValue} />
            {count > 0 && <p className="summary" role="status">{count === 1 ? 'One thing needs' : `${count} things need`} fixing before this can be issued.</p>}
            {failed && <p className="summary" role="alert">{failed}</p>}
            <button type="button" className="button main" onClick={issue} disabled={busy}>{busy ? 'Issuing...' : 'Issue credential'}</button>
          </section>
          <aside>
            <h2>Preview</h2>
            <Viewer credential={draft} template={type.templateFile} title="Preview of the credential" />
          </aside>
        </main>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
