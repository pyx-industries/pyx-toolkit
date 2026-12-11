import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Handlebars from 'handlebars';

/** Fills the template from the credential alone, the way any UNTP viewer does. */
export function Viewer({ credential, template, title }: { credential: unknown; template: string; title: string }) {
  const [source, setSource] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    fetch(`/.well-known/render-templates/${template}`).then((r) => r.text()).then(setSource);
  }, [template]);
  const fill = useMemo(() => (source ? Handlebars.compile(source) : null), [source]);
  const html = fill ? fill(credential) : '';

  // Changing srcDoc reloads the frame, which blinks on every keystroke. So the
  // page inside is updated in place, keeping "All details" open if it was.
  const show = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body || !html) return;
    const next = new DOMParser().parseFromString(html, 'text/html');
    if (doc.head.innerHTML !== next.head.innerHTML) doc.head.innerHTML = next.head.innerHTML;
    const open = [...doc.querySelectorAll('details')].map((d) => d.open);
    doc.body.innerHTML = next.body.innerHTML;
    doc.querySelectorAll('details').forEach((d, i) => { d.open = open[i] ?? d.open; });
  }, [html]);
  useEffect(show, [show]);

  // allow-same-origin lets us write into the frame. Without allow-scripts,
  // nothing in a credential's page can run.
  return <iframe ref={frame} className="viewer" title={title} sandbox="allow-same-origin" srcDoc="<!doctype html><html><body></body></html>" onLoad={show} />;
}
