// The fields of the form, the example, and turning what was typed into what the toolkit's DFR issuer takes.
import { createHash } from 'node:crypto';
import { activities, countries, materials } from './lists.js';

const pick = (l) => l.items.map(([c, n]) => [c, n]);
export const groups = [
  { title: 'The record', fields: [
    { name: 'credentialName', label: 'Name of the record', hint: 'Everyone who opens the record sees this name.', max: 200, required: true, example: 'EXAMPLE facility record: River Bend Sawmill' }] },
  { title: 'The facility', fields: [
    { name: 'facilityName', label: 'Name of the facility', max: 200, required: true, example: 'EXAMPLE River Bend Sawmill' },
    { name: 'description', label: 'Description', hint: "What it is and what it's for, in a sentence or two.", max: 1000, area: true, example: "A made-up sawmill that cuts plantation pine into building timber. It doesn't exist: this is an example." },
    { name: 'activity', label: 'What it mainly does', options: pick(activities), required: true, example: 'C' }] },
  { title: 'Where it is', fields: [
    { name: 'street', label: 'Street and number', max: 200, required: true, example: '12 Example Road' },
    { name: 'locality', label: 'Town or city', max: 100, required: true, half: true, example: 'Sampletown' },
    { name: 'region', label: 'State or region', max: 100, required: true, half: true, example: 'Victoria' },
    { name: 'postcode', label: 'Postcode', max: 20, required: true, half: true, example: '3000' },
    { name: 'country', label: 'Country', options: countries, required: true, half: true, example: 'AU' },
    { name: 'latitude', label: 'Latitude', hint: 'Between -90 and 90. Fill in both or neither.', max: 20, half: true, number: [-90, 90], example: '-37.05' },
    { name: 'longitude', label: 'Longitude', hint: 'Between -180 and 180.', max: 20, half: true, number: [-180, 180], example: '145.25' }] },
  { title: 'The main material it uses', note: "You can leave this whole part empty. If you fill in one box, the record needs the first four.", fields: [
    { name: 'material', label: 'Name of the material', max: 200, example: 'Pine logs' },
    { name: 'materialType', label: 'Kind of material', options: pick(materials), example: '03' },
    { name: 'materialCountry', label: 'Country it comes from', options: countries, half: true, example: 'AU' },
    { name: 'materialShare', label: 'Share of the total weight, in %', max: 10, half: true, number: [0, 100], percent: true, example: '95' },
    { name: 'materialRecycled', label: 'How much of it is recycled, in %', max: 10, half: true, number: [0, 100], percent: true, example: '0' }] },
  { title: 'A document that belongs with it', note: 'A certificate or report that is already on the web. You can leave this empty.', fields: [
    { name: 'documentName', label: 'Name of the document', max: 200, example: 'Example forest certificate' },
    { name: 'documentLink', label: 'Web address of the document', max: 1000, example: 'https://example.com/forest-certificate' }] },
];
export const fields = groups.flatMap((g) => g.fields);
export const example = Object.fromEntries(fields.map((f) => [f.name, f.example]));

export function readForm(given) {
  const v = {}, errors = {};
  for (const f of fields) {
    let t = String(given[f.name] ?? '').replace(/\r\n/g, '\n').trim();
    if (f.percent) t = t.replace(/(\d)\s*%$/, '$1');
    v[f.name] = t;
    if (f.required && !t) errors[f.name] = f.options ? 'Choose one.' : 'This one is required.';
    else if (f.max && t.length > f.max) errors[f.name] = `This is too long: at most ${f.max} characters.`;
    else if (t && f.options && !f.options.some(([c]) => c === t)) errors[f.name] = 'Choose one from the list.';
    else if (t && f.number && !(/^-?\d+([.,]\d+)?$/.test(t) && number(t) >= f.number[0] && number(t) <= f.number[1])) errors[f.name] = `This has to be a number between ${f.number[0]} and ${f.number[1]}.`;
  }
  const together = (names, message) => { if (names.some((n) => v[n])) for (const n of names) if (!v[n]) errors[n] ??= message; };
  together(['latitude', 'longitude'], 'Fill in both, or leave both empty.');
  together(['documentName', 'documentLink'], 'Fill in both, or leave both empty.');
  const m = ['material', 'materialType', 'materialCountry', 'materialShare'];
  if (v.materialRecycled || m.some((n) => v[n])) for (const n of m) if (!v[n]) errors[n] ??= 'Fill this in too, or leave the whole part empty.';
  if (v.documentLink && !errors.documentLink && !(URL.canParse(v.documentLink) && /^https?:$/.test(new URL(v.documentLink).protocol))) errors.documentLink = 'This has to be a complete web address that starts with https://.';
  return { values: v, errors };
}

const number = (t) => Number(t.replace(',', '.'));
const share = (t) => +(number(t) / 100).toFixed(6);
const class_ = (l, code) => ({ code, name: l.items.find(([c]) => c === code)[1], schemeId: l.id, schemeName: l.name });

/** The same facility, typed the same way, always gets the same ID, so its records belong together. */
function facilityId(did, v) {
  const h = createHash('sha256').update(JSON.stringify([did, ...[v.facilityName, v.street, v.postcode, v.country].map((x) => x.toLowerCase())])).digest('hex');
  return `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function toInput(v, did) {
  return {
    internalName: '', credentialName: v.credentialName,
    facility: {
      id: facilityId(did, v), name: v.facilityName, ...(v.description ? { description: v.description } : {}), countryOfOperationCode: v.country, functions: [class_(activities, v.activity)],
      address: { streetAddress: v.street, postalCode: v.postcode, addressLocality: v.locality, addressRegion: v.region, addressCountryCode: v.country },
      ...(v.latitude ? { locationInformation: { geoLocation: { latitude: number(v.latitude), longitude: number(v.longitude) } } } : {}),
    },
    materials: v.material ? [{ materialName: v.material, materialType: class_(materials, v.materialType), originCountryCode: v.materialCountry, massFraction: share(v.materialShare), ...(v.materialRecycled ? { recycledMassFraction: share(v.materialRecycled) } : {}) }] : [],
    externalCredentials: v.documentLink ? [{ linkName: v.documentName, linkURL: v.documentLink }] : [],
  };
}
