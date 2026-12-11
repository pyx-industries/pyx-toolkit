/** Everything that's particular to a DPP. The rest is shared. */
import type { JsonSchema } from '../model.js';
import type { CredentialType } from './credential-type.js';
import { COUNTRIES, GRANULARITY } from './lists.js';
import { CLAIM, DIMENSIONS, IMAGE, LINK, MATERIAL, PRODUCT_CODE, RELATED_PARTY, under } from './words.js';
import schema from './schemas/untp-dpp-0.7.0.json' with { type: 'json' };

const linkFirst = ['linkName', 'linkURL'];

export const DPP: CredentialType = {
  credentialType: 'DigitalProductPassport',
  version: '0.7.0',
  title: 'Digital Product Passport',
  about: "Describes a product: what it is, what's in it and where it was made.",
  schema: schema as unknown as JsonSchema,
  templateFile: 'untp-dpp-v1.html',
  wording: {
    '': {
      order: [
        ...['name', 'countryOfProduction', 'productCategory', 'idGranularity', 'id', 'idScheme', 'producedAtFacility'],
        ...['description', 'modelNumber', 'batchNumber', 'itemNumber', 'productionDate', 'expiryDate', 'dimensions'],
        ...['materialProvenance', 'performanceClaim', 'productLabel', 'productImage', 'packaging', 'relatedParty', 'relatedDocument'],
      ],
    },
    name: { label: 'Product name', help: '', example: 'Merino wool yarn' },
    countryOfProduction: { label: 'Made in', help: '', pick: COUNTRIES },
    ...under('productCategory', PRODUCT_CODE),
    idGranularity: { label: 'What this passport covers', help: '', pick: GRANULARITY },
    id: { label: 'Product ID', help: 'A web address or DID that belongs to this product alone.', example: 'https://example.com/products/1234' },
    idScheme: { label: 'Who gives out that ID', help: 'The numbering scheme it comes from. If it is your own, say so.', order: ['name', 'id'] },
    'idScheme.name': { label: 'Scheme name', help: '', example: 'Example Wool Mill codes' },
    'idScheme.id': { label: 'Scheme address', help: '', example: 'https://example.com/products' },
    producedAtFacility: { label: 'Where it was made', help: '', order: ['name', 'id'] },
    'producedAtFacility.name': { label: 'Facility name', help: '', example: 'Example Wool Mill' },
    'producedAtFacility.id': { label: 'Facility ID', help: 'For example the ID on its Digital Facility Record.', example: 'https://example.com/facilities/1' },
    'producedAtFacility.registeredId': { label: 'Registration number', help: 'Its number on an official register.', example: '1234567' },
    description: { help: 'What it is, in a sentence or two.', example: 'Two-ply yarn for knitting.' },
    modelNumber: { label: 'Model number', help: '', example: 'YARN-2' },
    batchNumber: { label: 'Batch number', help: '', example: '6789' },
    itemNumber: { label: 'Serial number', help: '', example: '12345678' },
    productionDate: { label: 'Date made', help: '' },
    expiryDate: { label: 'Use by', help: 'When it is no longer fit for use.' },
    ...under('productImage', { ...LINK, '': { label: 'Picture', help: 'A link to a picture of it.', order: linkFirst } }),
    ...under('dimensions', { ...DIMENSIONS, '': { label: 'Size and weight', help: '' } }),
    ...under('materialProvenance', { ...MATERIAL, '': { label: 'What it is made of', help: 'Each material and where it comes from.' } }),
    ...under('packaging', {
      '': { label: 'Packaging', help: '', order: ['description', 'materialUsed'] },
      description: { label: 'Kind of packaging', help: '', example: 'Cardboard box' },
      ...under('dimensions', { ...DIMENSIONS, '': { label: 'Size and weight of the packaging', help: '' } }),
      ...under('materialUsed', { ...MATERIAL, '': { label: 'What the packaging is made of', help: '' } }),
      ...under('packageLabel', { ...IMAGE, '': { label: 'Marks on the packaging', help: '' } }),
      ...under('performanceClaim', { ...CLAIM, '': { ...CLAIM[''], label: 'Claims about the packaging' } }),
    }),
    ...under('productLabel', { ...IMAGE, '': { label: 'Labels and marks', help: 'Small images, such as a certification mark.' } }),
    ...under('performanceClaim', CLAIM),
    ...under('relatedParty', RELATED_PARTY),
    ...under('relatedDocument', { ...LINK, '': { label: 'Documents', help: 'Links to more about the product.', order: linkFirst } }),
  },
};
