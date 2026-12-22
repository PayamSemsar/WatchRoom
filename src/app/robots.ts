import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Rooms are private. API routes and room pages must never be indexed.
        disallow: ["/api/", "/room/", "/fa/room/", "/en/room/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
