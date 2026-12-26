import type { MetadataRoute } from "next";

import { publicEnv } from "@/lib/public-env";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/login", "/impressum", "/datenschutz", "/agb"].map((path) => ({ url: `${publicEnv.appUrl}${path}` }));
}
