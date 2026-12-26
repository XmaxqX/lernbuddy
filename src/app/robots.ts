import type { MetadataRoute } from "next";

import { publicEnv } from "@/lib/public-env";

/** Search engines only get to see what is there without an account. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/$", "/login$", "/impressum$", "/datenschutz$", "/agb$", "/widerruf$", "/_next/static/", "/icons/"], disallow: "/" },
    sitemap: `${publicEnv.appUrl}/sitemap.xml`,
  };
}
