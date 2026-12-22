import metrics from './lists/untp-performance-metrics.json' with { type: 'json' };
import topics from './lists/untp-conformity-topics.json' with { type: 'json' };

/**
 * Countries by ISO 3166-1 code, named by the browser or Node. These codes are reserved or regional, not countries.
 * The second line is codes ISO retired that Firefox still names after a current country (CT as Kiribati, JT as
 * U.S. Outlying Islands); listing them would put that country in twice, under the wrong code first.
 */
const NOT_COUNTRIES = new Set(
  ('AC AN BU CP CQ CS DD DG DY EA EU EZ FX HV IC NH NT QO QU RH SU TA TP UK UN VD XA XB XK YD YU ZR ZZ ' +
    'CT FQ JT MI NQ PC PU PZ WK').split(' '),
);
const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

export const COUNTRIES = letters
  .flatMap((a) => letters.map((b) => a + b))
  .filter((code) => !NOT_COUNTRIES.has(code))
  .flatMap((code) => {
    const name = names.of(code);
    return name ? [{ label: name, value: { countryCode: code, countryName: name } }] : [];
  })
  .sort((a, b) => a.label.localeCompare(b.label, 'en'));

/**
 * UNTP's own two classifications, for what a claim is about and what was measured. IDs, names and groups
 * copied on 11 Dec 2026 from https://opensource.unicc.org/un/unece/uncefact/spec-untp (CC BY 4.0):
 * artefacts/vocabularies/untp-topics (version 0.2.0-working) and untp-metrics (version 0.1.0-working).
 */
const untp = (type: string, base: string, list: { groups: string[][]; entries: string[][] }) => {
  const groups = new Map(list.groups as [string, string][]);
  return (list.entries as [string, string, string][]).map(([id, name, group]) => ({ label: name, value: { type: [type], id: base + id, name }, group: groups.get(group)! }));
};
export const TOPICS = untp('ConformityTopic', 'https://vocabulary.uncefact.org/conformity-topics/', topics);
export const METRICS = untp('PerformanceMetric', 'https://vocabulary.uncefact.org/performance-metrics/', metrics);

const named = (entries: Record<string, string>) => Object.entries(entries).map(([value, label]) => ({ label, value }));

/** The schema's own list of roles, in plain words. */
export const ROLES = named({
  owner: 'Owner',
  producer: 'Producer',
  manufacturer: 'Manufacturer',
  processor: 'Processor',
  remanufacturer: 'Remanufacturer',
  recycler: 'Recycler',
  operator: 'Operator',
  serviceProvider: 'Service provider',
  inspector: 'Inspector or tester',
  certifier: 'Certifier',
  logisticsProvider: 'Logistics provider',
  carrier: 'Carrier',
  consignor: 'Sender of the goods',
  consignee: 'Receiver of the goods',
  importer: 'Importer',
  exporter: 'Exporter',
  distributor: 'Distributor',
  retailer: 'Retailer',
  brandOwner: 'Brand owner',
  regulator: 'Regulator',
});

/** What a product ID stands for. The schema's own three. */
export const GRANULARITY = named({ model: 'Every product of this model', batch: 'One batch', item: 'One single item' });

/** A few of IANA's media types (https://www.iana.org/assignments/media-types). */
export const IMAGE_TYPES = named({ 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/svg+xml': 'SVG' });
export const MEDIA_TYPES = [...named({ 'application/pdf': 'PDF', 'text/html': 'Web page', 'application/json': 'JSON', 'application/vc+jwt': 'Signed credential' }), ...IMAGE_TYPES];
