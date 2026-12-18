/**
 * What she can wear. Her body is whole underneath; the model holds each garment, and the skin
 * that shows without it, as a piece of its own (art/character.py). An outfit is the list of
 * pieces that show. Her linen is always worn under everything, or by itself.
 */
export const PIECES = [
  "wear_dress",
  "wear_shift",
  "wear_drawers",
  "wear_shoes",
  "skin_shoulders",
  "skin_legs",
  "skin_feet",
] as const;
export type WornPiece = (typeof PIECES)[number];

export interface Outfit {
  id: string;
  name: string;
  shows: readonly WornPiece[];
}
export const OUTFITS: readonly [Outfit, ...Outfit[]] = [
  {
    id: "dress",
    name: "White dress",
    shows: ["wear_dress", "wear_drawers", "wear_shoes", "skin_legs"],
  },
  {
    id: "linen",
    name: "Linen shift",
    shows: ["wear_shift", "wear_drawers", "skin_shoulders", "skin_legs", "skin_feet"],
  },
];
export const outfitNamed = (id: string | null): Outfit =>
  OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];
export const outfitAfter = (o: Outfit): Outfit =>
  OUTFITS[(OUTFITS.indexOf(o) + 1) % OUTFITS.length] ?? OUTFITS[0];
