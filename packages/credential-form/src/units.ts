/**
 * Short, readable units for UN/ECE Recommendation 20 codes, for showing a
 * quantity to people: "500 kg", not "500 KGM". Display only: a credential
 * keeps the code it was signed with. The display templates carry the same
 * list in their "unit" partial (a template can't bring its own code), and a
 * test keeps the two the same.
 */
export const UNIT_SYMBOLS: Readonly<Record<string, string>> = Object.freeze({
  KGM: 'kg',
  GRM: 'g',
  TNE: 't',
  LTR: 'L',
  MTR: 'm',
  MTK: 'm²',
  MTQ: 'm³',
  H87: 'piece(s)',
  EA: 'each',
});

/** The readable unit for a code, or the code itself when it isn't listed. */
export function readableUnit(code: string): string {
  return Object.hasOwn(UNIT_SYMBOLS, code) ? UNIT_SYMBOLS[code]! : code;
}
