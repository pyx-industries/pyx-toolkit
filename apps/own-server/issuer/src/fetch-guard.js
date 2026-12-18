// Fetches a record from an address somebody typed. Only http(s), at most 1 MB and 10 seconds, and never an address inside
// your own network, except the kit's own storage. Names are looked up once and that same answer is used to connect, so a
// name can't point somewhere else in between. Every redirect is checked again.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

export const MAX_BYTES = 1_000_000;
const MAX_MS = 10_000, REDIRECTS = 3;

export class FetchRefused extends Error {}

const inside4 = new net.BlockList(), public6 = new net.BlockList(), inside6 = new net.BlockList();
for (const r of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24',
  '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4']) inside4.addSubnet(...split(r), 'ipv4');
public6.addSubnet('2000::', 3, 'ipv6'); // the only IPv6 range that's handed out to the public internet
for (const r of ['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20']) inside6.addSubnet(...split(r), 'ipv6');
function split(r) { const [a, n] = r.split('/'); return [a, Number(n)]; }

export function isPublicAddress(ip) {
  if (net.isIPv4(ip)) return !inside4.check(ip, 'ipv4');
  return net.isIPv6(ip) && public6.check(ip, 'ipv6') && !inside6.check(ip, 'ipv6');
}

const refuse = () => new FetchRefused("That address is inside this computer or its network, and this page doesn't open those. If you have the record as a file, choose the file instead.");

function guardedLookup(name, options, done) {
  dns.lookup(name, { ...options, all: true }, (err, list) => {
    if (err) return done(err);
    if (!list.length || !list.every((a) => isPublicAddress(a.address))) return done(refuse());
    return options.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

function get(url, own, signal) {
  return new Promise((ok, no) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!own && net.isIP(host) && !isPublicAddress(host)) return no(refuse());
    const req = (url.protocol === 'https:' ? https : http).get(url, {
      signal, agent: false, headers: { accept: 'application/vc+jwt, application/json;q=0.9, */*;q=0.1', 'user-agent': 'dfr-issuer' }, ...(own ? {} : { lookup: guardedLookup }),
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { res.destroy(); return ok({ to: res.headers.location }); }
      if (res.statusCode !== 200) { res.destroy(); return no(new FetchRefused(`That address answered with error ${res.statusCode}, so there's no record to bring over. Check the link.`)); }
      const parts = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > MAX_BYTES) { res.destroy(); no(new FetchRefused("What's at that address is larger than 1 MB. A record is much smaller, so this isn't one.")); } else parts.push(c); });
      res.on('end', () => ok({ body: Buffer.concat(parts), type: res.headers['content-type'] ?? '' }));
      res.on('error', no);
    });
    req.on('error', no);
  });
}

export async function fetchRecord(link, storageUrl) {
  const signal = AbortSignal.timeout(MAX_MS);
  let url;
  try { url = new URL(link); } catch { throw new FetchRefused("That isn't a complete web address. It has to start with https:// or http://."); }
  for (let i = 0; i <= REDIRECTS; i++) {
    if (!/^https?:$/.test(url.protocol)) throw new FetchRefused('Only addresses that start with https:// or http:// work here.');
    if (url.username || url.password) throw new FetchRefused("That address has a name or password in it. Use a link without one.");
    let r;
    try { r = await get(url, url.origin === new URL(storageUrl).origin, signal); } catch (e) {
      if (e instanceof FetchRefused) throw e;
      if (signal.aborted) throw new FetchRefused("That address didn't answer within 10 seconds. Try again, or choose the file instead.");
      if (['ENOTFOUND', 'EAI_AGAIN'].includes(e.code)) throw new FetchRefused("That address doesn't exist, or this computer has no internet right now. Check the link.");
      throw new FetchRefused("That address couldn't be opened. Check the link, or choose the file instead.");
    }
    if (!r.to) return r;
    if (!URL.canParse(r.to, url)) break;
    url = new URL(r.to, url);
  }
  throw new FetchRefused('That address keeps sending this page on to other addresses. Use the link to the record itself, or choose the file.');
}
