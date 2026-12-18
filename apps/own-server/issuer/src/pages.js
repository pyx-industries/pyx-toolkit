// The pages. `html` escapes everything that's put into it, except what `html` made itself.
import { readFileSync } from 'node:fs';
import { groups } from './form.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : v === null || v === undefined || v === false ? '' : esc(v));
export const html = (parts, ...values) => new Safe(parts.reduce((out, p, i) => out + p + (i < values.length ? put(values[i]) : ''), ''));

const when = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const whenExact = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const day = (d) => (d && !Number.isNaN(Date.parse(d)) ? html`<time datetime="${d}" data-local="day">${when.format(new Date(d))}</time>` : 'Unknown');
const moment = (d) => (d && !Number.isNaN(Date.parse(d)) ? html`<time datetime="${d}" data-local>${whenExact.format(new Date(d))} UTC</time>` : 'unknown time');
const lines = (t) => t.split('\n').map((l, i) => html`${i ? html`<br>` : ''}${l}`);
const isLink = (t) => /^https?:\/\//.test(t);

// The footer under every page is plain HTML in public/footer.html. Change that file, or delete it for no footer.
const footer = (() => { try { return readFileSync(new URL('../public/footer.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->\s*/g, ''); } catch { return ''; } })();

export function layout({ title, who, here, body, refresh }) {
  const tab = (path, name) => html`<a href="${path}"${here === path ? html` aria-current="page"` : ''}>${name}</a>`;
  return `<!doctype html>\n${html`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} - Your own issuer</title>
<link rel="stylesheet" href="/style.css"><link rel="icon" href="/icon.svg" type="image/svg+xml"><script src="/app.js" defer></script>${refresh ? html`<noscript><meta http-equiv="refresh" content="${refresh}"></noscript>` : ''}</head>
<body><a class="skip" href="#main">Skip to the page</a>
<header><div class="wide"><span class="brand">Your own issuer</span>
${who?.allowed ? html`<nav aria-label="Pages">${tab('/library', 'Library')}${tab('/issue', 'Issue a record')}${tab('/bring', 'Bring over a record')}${tab('/did', 'Your DID')}</nav>` : ''}
${who ? html`<form class="out" method="post" action="/sign-out">${csrf(who)}<span>${who.name}</span><button class="plain">Sign out</button></form>` : ''}</div></header>
<main id="main" tabindex="-1" class="wide">${body}</main>${new Safe(footer)}</body></html>`}`;
}
const csrf = (who) => html`<input type="hidden" name="csrf" value="${who.csrf}">`;
const alert = (title, text) => html`<div class="note bad" role="alert"><strong>${title}</strong><p>${text}</p></div>`;

export const signIn = ({ next, problem }) => html`${problem ? alert("You're not signed in", problem) : ''}
<h1>Issue records from your own server</h1>
<p class="lead">This page signs facility records in your organisation's name, so you have to sign in first.</p>
<p><a class="button" href="/sign-in?next=${encodeURIComponent(next)}">Sign in</a></p>
<p class="quiet">You go to your own login server on this computer. The start command shows where to find the name and password.</p>`;

export const signedOut = ({ noAnswer }) => html`<h1>You're signed out</h1>
${noAnswer ? alert("The login server didn't answer", "You're signed out of this app, but maybe not of the login server. Close the browser to be sure.") : html`<p class="lead">You're signed out here and at your login server.</p>`}
<p><a class="button" href="/">Sign in again</a></p>`;

export const wrongGroup = ({ who, group }) => html`<h1>This account can't issue records</h1>
<p class="lead">You're signed in as ${who.name}, but that account isn't in the group "${group}".</p>
<p>Only people in that group can use this app, because everything here is signed in your organisation's name. Sign out and use another account, or add this one to the group at your login server.</p>`;

export const problem = ({ title, text, back = '/library', action = 'Back to the library' }) => html`<h1>${title}</h1><p class="lead">${text}</p><p><a class="button" href="${back}">${action}</a></p>`;

// ---- the DID
const NEW_DID = "This is a new DID, on your own server. You can only keep using your old one from Pyx if Pyx helps with that.";
export const makeDid = ({ who, name = '', error, existing, failed, first }) => html`${first ? html`<div class="note" role="status"><p>You need a DID before you can issue a record, so make it here first.</p></div>` : ''}${failed ? alert('Your DID was not made', failed) : ''}
<h1>Make your own DID</h1>
<p class="lead">A DID is the address that records are signed with. Anyone who checks a record finds your public key there.</p>
<p>${NEW_DID}</p>
${existing ? html`<div class="note"><strong>This server already has a DID</strong><p class="code">${existing}</p><p>Fill in your organisation's name, and this app goes on using it.</p></div>` : ''}
<form method="post" action="/did" data-once="${existing ? 'Saving' : 'Making your DID'}">${csrf(who)}
${input({ name: 'organisation', label: 'Name of your organisation', hint: 'This name is shown on every record you issue.', max: 100, required: true }, name, error)}
<p><button>${existing ? 'Use this DID' : 'Make my DID'}</button></p></form>`;

export const did = ({ organisation, did: d, page, fresh, playground }) => html`${fresh ? html`<div class="note ok" role="status"><strong>Your DID is made</strong><p>You can issue your first record now.</p></div>` : ''}
<h1>Your DID</h1>
<dl><div><dt>Organisation</dt><dd>${organisation}</dd></div><div><dt>DID</dt><dd class="code">${d.did}</dd></div>${page ? html`<div><dt>Its page, with your public key</dt><dd class="code"><a href="${page}">${page}</a></dd></div>` : ''}<div><dt>Made on</dt><dd>${day(d.createdAt.toISOString())}</dd></div></dl>
<p>${NEW_DID}</p>
${page && /^https:\/\/([^/]+\.)?localhost[:/]/.test(page) ? html`<p>This address only works on this computer. Your browser warns about its certificate, because the certificate was made here too. For real use you need a web address of your own, with https.</p>` : ''}
${fresh ? html`<p><a class="button" href="/issue">Issue a record</a></p>` : ''}`;

// ---- the form
function input(f, value = '', error) {
  const id = `f-${f.name}`, about = [f.hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  const more = html`${f.required ? html` required` : ''}${about ? html` aria-describedby="${about}"` : ''}${error ? html` aria-invalid="true"` : ''}${f.example !== undefined ? html` data-example="${f.example}"` : ''}`;
  return html`<div class="field${f.half ? ' half' : ''}"><label for="${id}">${f.label} <span class="need">${f.required ? '(required)' : '(optional)'}</span></label>
${f.hint ? html`<p class="hint" id="${id}-hint">${f.hint}</p>` : ''}${error ? html`<p class="error" id="${id}-error">${error}</p>` : ''}
${f.options ? html`<select id="${id}" name="${f.name}"${more}><option value="">Choose one</option>${f.options.map(([c, n]) => html`<option value="${c}"${c === value ? html` selected` : ''}>${n}</option>`)}</select>`
    : f.area ? html`<textarea id="${id}" name="${f.name}" rows="3" maxlength="${f.max}"${more}>${value}</textarea>`
      : html`<input id="${id}" name="${f.name}" value="${value}" autocomplete="off"${f.number ? html` inputmode="decimal"` : ''} maxlength="${f.max}"${more}>`}</div>`;
}

export const issue = ({ who, press, values = {}, errors = {}, failed, organisation, did: d }) => {
  const wrong = groups.flatMap((g) => g.fields).filter((f) => errors[f.name]);
  return html`${failed ? alert('The record was not issued', failed) : ''}
${wrong.length ? html`<div class="note bad" role="alert"><strong>${wrong.length === 1 ? 'One box needs' : `${wrong.length} boxes need`} another look. Nothing was issued.</strong><ul>${wrong.map((f) => html`<li><a href="#f-${f.name}">${f.label}</a>: ${errors[f.name]}</li>`)}</ul></div>` : ''}
<h1>Issue a facility record</h1>
<p class="lead">You sign this as ${organisation}. Anyone with the link can read the whole record, so leave out what isn't public.</p>
<span role="status" data-filled></span>
<form id="issue" method="post" action="/issue" novalidate data-once="Signing the record">${csrf(who)}<input type="hidden" name="press" value="${press}">
${groups.map((g) => html`<fieldset><legend>${g.title}</legend>${g.note ? html`<p class="hint">${g.note}</p>` : ''}<div class="fields">${g.fields.map((f) => input(f, values[f.name], errors[f.name]))}</div></fieldset>`)}
<p class="quiet">Signed with <span class="code">${d}</span></p>
<p><button>Issue the record</button></p></form>`;
};

// ---- the library
const badge = (o) => html`<span class="result ${o.kind}">${o.label}</span>`;
export const library = ({ rows, total, q, problem: p, unreadable, more }) => html`<h1>Library</h1>
${p ? html`${alert("Your library can't be shown right now", p)}<p><a class="button" href="/library">Try again</a></p>` : total === 0 ? html`<p class="lead">There are no records on this server yet.</p>
<p><a class="button" href="/issue">Issue your first record</a></p><p>Or <a href="/bring">bring over a record</a> you already have from Pyx.</p>` : html`
<form class="search" method="get" action="/library" role="search"><label for="q">Search by name, facility, product or issuer</label><div><input id="q" name="q" value="${q}" maxlength="100"><button class="second">Search</button></div></form>
<p class="quiet" role="status">${q ? html`${rows.length} of ${total} ${total === 1 ? 'record' : 'records'} with "${q}". <a href="/library">Show all</a>` : `${total} ${total === 1 ? 'record' : 'records'}, last added first.`}${more ? ' Only the last 1000 added are shown.' : ''}${unreadable ? ` Your RI couldn't read ${unreadable} more.` : ''}</p>
${rows.length ? html`<table><thead><tr><th scope="col">Record</th><th scope="col">Facility or product</th><th scope="col">Date</th><th scope="col">Where from</th><th scope="col">Last check</th></tr></thead><tbody>
${rows.map((r) => html`<tr><th scope="row"><a href="/records/${r.id}">${r.name}</a></th><td data-label="${r.type === 'DPP' ? 'Product' : 'Facility'}">${r.facility || 'Not given'}</td><td data-label="Date">${day(r.date)}</td><td data-label="Where from">${r.own ? 'Issued here' : 'Brought over'}</td><td data-label="Last check">${badge(r.outcome)}${r.outcome.at ? html`<span class="quiet"> ${moment(r.outcome.at)}</span>` : ''}</td></tr>`)}</tbody></table>` : ''}`}`;

const WORDS = { pass: 'Passed', fail: 'Failed', not_run: 'Not checked' }, KIND = { pass: 'ok', fail: 'bad', not_run: 'none' };
const EXPLAIN = {
  ok: 'Your own RI checked this record and found nothing wrong.',
  warn: 'The signature is real, but look at the points below that did not pass.',
  bad: "Don't rely on this record as it is. The points below say what's wrong.",
  noresult: "The check couldn't be finished, so this says nothing about the record, good or bad. Try again.",
  none: 'This record is signed, but nobody has checked it since. Press "Check again" to do it now.',
  busy: 'Your own RI is checking this record. That takes a few seconds, and this page shows the result by itself.',
  slow: 'Your own RI is still checking this record. Usually a page the check needs, such as the DID page, is answering slowly, and the RI tries again by itself, sometimes for half an hour or more. This page shows the result by itself.',
};
const checked = (o) => html`<div class="check ${o.kind}"><p class="verdict">${o.label}</p><p>${EXPLAIN[o.kind]}</p>${o.why ? html`<p class="quiet">What the RI said: ${o.why}</p>` : ''}${o.note ? html`<p class="quiet">${o.note}</p>` : ''}
${o.checks.length ? html`<ul class="points">${o.checks.map((c) => html`<li><span class="result ${KIND[c.result]}">${WORDS[c.result]}</span> ${c.what}</li>`)}</ul>` : ''}${o.at ? html`<p class="quiet">Checked by your RI on ${moment(o.at)}</p>` : ''}</div>`;
export const result = ({ id, outcome: o }) => html`<div id="result" aria-live="polite"${o.kind === 'busy' || o.kind === 'slow' ? html` aria-busy="true" data-poll="/records/${id}/result"${o.kind === 'slow' ? html` data-every="10000"` : ''}` : ''}>${checked(o)}</div>`;
const table = (rows) => html`<dl>${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${isLink(v) ? html`<span class="code">${v}</span>` : lines(v)}</dd></div>`)}</dl>`;
// What the record says: filled in by the record's own template when there is one, else our plain list, saying why.
const says = ({ name, look, rows, technical }) => html`<h2>What the record says</h2>
${look?.src ? html`<p class="quiet">Shown with the template the record names: ${look.name}, <span class="code">${look.where}</span></p>
<iframe class="record" src="${look.src}" title="${name}, shown with its own template" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>
<p><a href="${look.src}" target="_blank" rel="noopener">Open it on a page of its own</a></p>`
    : html`${look?.problem ? html`<p class="quiet">${look.problem} So it's shown here in plain words.</p>` : ''}${table(rows)}`}
<details><summary>Who signed it, and the technical details</summary>${table(technical)}</details>`;
const copy = (id, label, value) => html`<div class="copy"><label for="${id}">${label}</label><div><input id="${id}" value="${value}" readonly><button type="button" class="second" data-copy="${id}" data-js hidden>Copy</button></div></div>`;

export const record = (r) => html`${r.notice ? html`<div class="note ok" role="status"><strong>${r.notice}</strong></div>` : ''}
<p class="crumb"><a href="/library">Library</a></p>
<h1>${r.name}</h1>
<p class="lead">${r.own ? 'Issued here' : 'Brought over'}, dated ${day(r.date)}</p>
<h2>The check</h2>
${result(r)}
<form method="post" action="/records/${r.id}/check" data-once="Asking your RI">${csrf(r.who)}<p><button>Check again</button></p></form>
${r.depends.length ? html`<h2>What still depends on others</h2><p>You have your own copy of this record, but it wasn't signed on this server. Every check still needs these pages to be online:</p>
<ul class="depends">${r.depends.map(([what, where]) => html`<li>${what}: <span class="code">${where}</span></li>`)}</ul><p>If they go offline, the record itself stays here, but nobody can check it any more.</p>` : ''}
${r.unread ? html`<h2>What the record says</h2>${alert("The details can't be shown", r.unread)}` : says(r)}
<h2>Share it</h2>
${r.shareUrl ? html`${copy('share', 'Link to this record', r.shareUrl)}<p class="quiet">This link is for people.${r.fileUrl ? ' The playground needs the other address, further down this page.' : ''}</p>${r.local ? html`<p class="quiet">This link only works on this computer, because the kit runs on "localhost". With a web address of your own it works for everyone.</p>` : ''}` : html`<p>This record has no link on this server. Send people the file, or the link they already had.</p>`}
${r.unread ? '' : html`<p><a class="button second" href="/records/${r.id}/download">Download the record (.json)</a></p>`}
<h2>Check it in your playground</h2>
<p>The playground is a second way to check, and runs on this computer too. It doesn't look whether a record was cancelled; the check above does. It can't open a record from a link, so you give it the ${r.fileUrl ? 'address' : 'file'} yourself.</p>
${r.fileUrl ? html`${copy('file', 'Address of the record file', r.fileUrl)}<ol><li>Copy the address above. The button below does that too.</li><li>In the playground, under "or paste a URL", paste it in the box and press Fetch.</li><li>A green tick behind the record means it passed. Press the record to see each step.</li></ol>`
    : html`<ol><li>Download the record with the button above.</li><li>In the playground, drop the file in the box "Drag and drop, or click to select".</li><li>A green tick behind the record means it passed. Press the record to see each step.</li></ol>`}
<p><a class="button second" href="${r.playgroundUrl}" target="_blank" rel="noopener"${r.fileUrl ? html` data-copy="file"` : ''}>Open in your playground</a> <span role="status" data-copied></span></p>`;

export const shared = ({ name, trust, at, rows, technical, look }) => {
  const kind = trust.status === 'verified' ? 'ok' : trust.label === 'Not checked' ? 'noresult' : 'bad';
  return html`<h1>${name}</h1>
<h2>The check</h2>
<div class="check ${kind}"><p class="verdict">${kind === 'ok' ? 'Passed' : kind === 'bad' ? 'Failed' : 'No result'}</p><p>${kind === 'ok' ? "The signature is real, the record wasn't changed and it hasn't been cancelled." : kind === 'bad' ? "Don't rely on this record." : "The record couldn't be checked just now, so this says nothing about it, good or bad."}</p>
${kind === 'ok' ? '' : html`<p class="quiet">${trust.reason}</p>`}<p class="quiet">Checked by the issuer's own server on ${moment(at)}. You can also check the record yourself, with any tool for UN transparency records.</p></div>
${says({ name, look, rows, technical })}`;
};

// ---- bringing over
export const bring = ({ who, link = '', failed }) => html`${failed ? alert('The record was not brought over', failed) : ''}
<h1>Bring over a record</h1>
<p class="lead">Put a record you got through Pyx in your own library. Pyx keeps its copy: this copies, it doesn't move.</p>
<form method="post" action="/bring" enctype="multipart/form-data" data-once="Bringing it over">${csrf(who)}
<div class="field"><label for="f-file">The record's file</label><p class="hint" id="f-file-hint">On the record's page in Pyx, press "Download (.json)". Then choose that file here.</p><input id="f-file" name="file" type="file" accept=".json,.jwt,application/json" aria-describedby="f-file-hint"></div>
<p class="or">or</p>
<div class="field"><label for="f-link">The link to the record's file</label><p class="hint" id="f-link-hint">The link to the file itself, not to the page about it.</p><input id="f-link" name="link" inputmode="url" value="${link}" maxlength="2000" autocomplete="off" aria-describedby="f-link-hint"></div>
<p><button>Bring it over</button></p></form>
<h2>What still depends on Pyx</h2>
<p>You get your own copy of the record. Checking it still needs two pages that Pyx keeps online:</p>
<ul><li>the DID page, with the public key that the record was signed with</li><li>the status list, which says whether a record has been cancelled</li></ul>
<p>If those go offline, your copy stays, but nobody can check it any more. New records you issue here don't have that problem.</p>`;
