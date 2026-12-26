/** What a credit costs. Final prices for consumers, in euro cents. */
export const CREDIT_PACKS = [
  { credits: 1, cents: 499, recommended: false },
  { credits: 5, cents: 1999, recommended: true },
  { credits: 10, cents: 3499, recommended: false },
] as const;

export type PackSize = (typeof CREDIT_PACKS)[number]["credits"];

export function findPack(credits: number) {
  return CREDIT_PACKS.find((pack) => pack.credits === credits);
}
