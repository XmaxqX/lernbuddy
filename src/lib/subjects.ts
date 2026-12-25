export const COVER_COLORS = ["blue", "red", "yellow", "green", "violet", "orange", "brown", "grey"] as const;
export type CoverColor = (typeof COVER_COLORS)[number];

export interface Subject {
  id: string;
  name: string;
  color: CoverColor;
}

/** The covers many Austrian and German schools ask for. */
const USUAL_COVERS: [RegExp, CoverColor][] = [
  [/math|rechnen|statisti/i, "blue"],
  [/deutsch|german/i, "red"],
  [/engl/i, "yellow"],
  [/bio|umwelt|natur/i, "green"],
  [/physi/i, "violet"],
  [/chem/i, "orange"],
  [/geschicht|histor|geogr|politi/i, "brown"],
  [/informati|program|netz|computer|comput/i, "grey"],
];

/** Usual cover first, then the least used one. */
export function pickCover(name: string, taken: readonly string[]): CoverColor {
  const usual = USUAL_COVERS.find(([pattern]) => pattern.test(name))?.[1];
  if (usual) return usual;
  const count = (color: CoverColor) => taken.filter((other) => other === color).length;
  return [...COVER_COLORS].sort((a, b) => count(a) - count(b))[0];
}

export const COVER_CLASS: Record<CoverColor, string> = {
  blue: "bg-cover-blue",
  red: "bg-cover-red",
  yellow: "bg-cover-yellow",
  green: "bg-cover-green",
  violet: "bg-cover-violet",
  orange: "bg-cover-orange",
  brown: "bg-cover-brown",
  grey: "bg-cover-grey",
};

export function coverClass(color: string | null | undefined): string {
  return COVER_CLASS[color as CoverColor] ?? "bg-border";
}
