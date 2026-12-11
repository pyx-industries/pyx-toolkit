import type { Words } from '@pyx-industries/credential-form';
import { TYPES as UNTP_TYPES, type CredentialType } from '@pyx-industries/credential-form/types';

/** Made-up lists, to show how an app brings its own. Each entry puts a whole classification in the credential. */
const list = (what: string, names: Record<string, string>) =>
  Object.entries(names).map(([code, name]) => ({ label: name, value: { code, name, schemeId: `https://example.com/lists/${what}`, schemeName: `Example list of ${what}` } }));
const PRODUCTS = list('products', { WOOL: 'Raw wool', YARN: 'Wool yarn', FEED: 'Animal feed', BOX: 'Cardboard box' });
const ACTIVITIES = list('activities', { FARM: 'Farming', SPIN: 'Spinning', RECYCLE: 'Recycling', TEST: 'Testing' });
const STEPS = list('steps', { MAKE: 'Making', SEND: 'Sending', RECEIVE: 'Receiving', CHECK: 'Checking', REPAIR: 'Repairing' });

/** Which list goes with which field, wherever that field turns up in a type. */
const LISTS: Record<string, Words['pick']> = { productCategory: PRODUCTS, materialType: PRODUCTS, processCategory: ACTIVITIES, industryCategory: ACTIVITIES, activityType: STEPS };

const withLists = (type: CredentialType): CredentialType => ({
  ...type,
  wording: Object.fromEntries(
    Object.entries(type.wording).map(([path, words]) => {
      const pick = LISTS[path.split('.').at(-1)!];
      return [path, pick ? { ...words, pick, help: 'A short made-up list, only for this example.' } : words];
    }),
  ),
});

export type TypeKey = keyof typeof UNTP_TYPES;
export const TYPES = Object.fromEntries(Object.entries(UNTP_TYPES).map(([key, type]) => [key, withLists(type)])) as Record<TypeKey, CredentialType>;
export const isTypeKey = (key: unknown): key is TypeKey => typeof key === 'string' && Object.hasOwn(TYPES, key);

/**
 * Adds what the app fills in itself: the parts whose wording says `auto: true`.
 * The only one is a facility's ID, which has to be an address of your own.
 */
export const withAuto = (key: TypeKey, subject: unknown, publicUrl: string, uuid: string): unknown =>
  key === 'dfr' ? { ...(subject as object), id: `${publicUrl}/facilities/${uuid}` } : subject;
