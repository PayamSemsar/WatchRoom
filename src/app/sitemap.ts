import type { MetadataRoute } from "next";
import { locales } from "@/lib/i18n/config";
import { getSiteUrl } from "@/lib/seo";

const PUBLIC_PATHS = ["", "/create", "/join"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl();
  const lastModified = new Date();

  const entries: MetadataRoute.Sitemap = [];
  for (const path of PUBLIC_PATHS) {
    for (const locale of locales) {
      const languages: Record<string, string> = {};
      for (const alt of locales) {
        languages[alt] = `${base}/${alt}${path}`;
      }
      entries.push({
        url: `${base}/${locale}${path}`,
        lastModified,
        changeFrequency: path === "" ? "weekly" : "monthly",
        priority: path === "" ? 1 : 0.7,
        alternates: { languages },
      });
    }
  }
  return entries;
}
