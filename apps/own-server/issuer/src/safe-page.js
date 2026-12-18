// What a filled-in template may do to the frame it's shown in: no moving it elsewhere, and links open in a tab of
// their own. Runs inside the fill thread, under its time limit, and every step is linear in the page's length.

// Every <meta and <base becomes an element that does nothing, except a plain charset or viewport tag. Nothing is
// taken out, so no new tag can form from what's left around it.
const SAFE_META = /^<meta\s+(charset="[\w-]+"|name="viewport"\s+content="[^"<>]*")\s*\/?>/i;
export const tame = (page) => page.replace(/<(?=(meta|base)[\s/>])/gi, (lt, name, at) => (SAFE_META.test(page.slice(at, at + 300)) ? lt : '<x-'));

/** Where the first <head ...> tag ends, or -1. One pass over the page itself: if that <head has no > after it, no later one has. */
function headEnd(page) {
  const m = /<head(?=[\s/>])/i.exec(page);
  if (!m) return -1;
  const end = page.indexOf('>', m.index + 5);
  return end === -1 ? -1 : end + 1;
}

/** Links open in a new tab: a <base target> right after <head>, else after the doctype (one of up to 200 characters), else first. */
export function linksOut(page) {
  const base = '<base target="_blank">';
  let at = headEnd(page);
  if (at === -1) { const d = /^\s*<!doctype[^>]{0,200}>/i.exec(page); at = d ? d[0].length : 0; }
  return page.slice(0, at) + base + page.slice(at);
}
