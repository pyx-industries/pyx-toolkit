// Everything works without this file, except the example key, copying, and the result appearing by itself.
for (const e of document.querySelectorAll('[data-js]')) e.hidden = false;

const local = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const localDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const times = (root) => { for (const t of root.querySelectorAll('time[data-local]')) t.textContent = (t.dataset.local === 'day' ? localDay : local).format(new Date(t.dateTime)); };
times(document);

// A second press while the first is on its way does nothing. (The server makes sure of it too.)
for (const form of document.querySelectorAll('form[data-once]')) {
  const button = form.querySelector('button:not([type="button"])'), label = button.textContent;
  form.addEventListener('submit', (e) => {
    if (form.getAttribute('aria-busy')) return e.preventDefault();
    form.setAttribute('aria-busy', 'true'); button.textContent = `${form.dataset.once}...`;
    setTimeout(() => { button.disabled = true; });
  });
  addEventListener('pageshow', () => { form.removeAttribute('aria-busy'); button.disabled = false; button.textContent = label; });
}

// The example: Alt+Shift+D (Option+Shift+D on a Mac) fills the empty boxes. It's for testing, so the page doesn't show it.
const said = document.querySelector('[data-filled]');
if (said) addEventListener('keydown', (e) => {
  if (e.code !== 'KeyD' || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  for (const b of document.querySelectorAll('[data-example]')) if (!b.value.trim()) b.value = b.dataset.example;
  said.textContent = 'The example is filled in. Look it over, then press "Issue the record".';
});

// Copying
for (const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click', () => {
  const box = document.getElementById(b.dataset.copy), link = b.matches('a'), label = b.textContent;
  navigator.clipboard.writeText(box.value).then(() => {
    if (link) document.querySelector('[data-copied]').textContent = 'The address is copied. Paste it in the playground.';
    else { b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 2000); }
  }, () => { box.focus(); box.select(); });
});

// The result of a check appears by itself
async function poll() {
  const box = document.querySelector('[data-poll]');
  if (!box) return;
  await new Promise((r) => setTimeout(r, Number(box.dataset.every) || 1200));
  try {
    const r = await fetch(box.dataset.poll, { headers: { accept: 'text/html' } });
    if (r.redirected || r.status === 401) return location.reload();
    if (r.ok) {
      const fresh = new DOMParser().parseFromString(await r.text(), 'text/html').getElementById('result');
      if (!fresh.dataset.poll) { box.innerHTML = fresh.innerHTML; box.removeAttribute('aria-busy'); box.removeAttribute('data-poll'); times(box); return; }
      // Still checking, but maybe for longer now: show that, and ask less often.
      if (fresh.dataset.every && !box.dataset.every) { box.innerHTML = fresh.innerHTML; box.dataset.every = fresh.dataset.every; }
    }
  } catch { /* the server is away for a moment: ask again */ }
  poll();
}
poll();

// After a form came back with a problem, start at the problem
document.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
