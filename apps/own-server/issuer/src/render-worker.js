// Fills in one template, in its own thread, so a template that loops too long or grows too big can be stopped
// without stopping the app.
import { parentPort, workerData } from 'node:worker_threads';
import Handlebars from 'handlebars';
import { renderFieldsFromVc, renderTemplate } from '@pyx-industries/dfr-issuer';
import { linksOut, tame } from './safe-page.js';

const { body, claims, v1, trust, credentialUrl, max } = workerData;
const hb = Handlebars.create();
hb.unregisterHelper('log'); // a template from elsewhere doesn't get to write in our log
let out;
try {
  if (v1) {
    const fields = renderFieldsFromVc(claims, { trust, credentialUrl });
    out = renderTemplate(body, new Proxy(fields, { get: (f, k) => (Object.hasOwn(f, k) && typeof f[k] === 'string' ? f[k] : undefined) }));
  } else out = hb.compile(body, { knownHelpersOnly: true })(claims);
  parentPort.postMessage(out.length > max ? { problem: 'big' } : { html: linksOut(tame(out)) });
} catch { parentPort.postMessage({ problem: 'fill' }); }
