/** Values that are safe in the browser. Next.js inlines NEXT_PUBLIC_* by exact name. */
export const publicEnv = {
  appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  /** Bot protection is on when this is set. */
  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "",
  minAge: Number.parseInt(process.env.NEXT_PUBLIC_MIN_AGE ?? "18", 10) || 18,
  operator: process.env.NEXT_PUBLIC_OPERATOR ?? "",
  operatorAddress: process.env.NEXT_PUBLIC_OPERATOR_ADDRESS ?? "",
  /** More lines for the imprint, separated by "|". */
  operatorDetails: process.env.NEXT_PUBLIC_OPERATOR_DETAILS ?? "",
  uidNumber: process.env.NEXT_PUBLIC_UID_NUMBER ?? "",
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "",
  contactPhone: process.env.NEXT_PUBLIC_CONTACT_PHONE ?? "",
} as const;
