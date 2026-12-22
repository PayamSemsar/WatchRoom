import type { Metadata } from "next";
import { locales, type Locale } from "./i18n/config";

export function getSiteUrl(): string {
  const fallback = "http://localhost:3000";
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? fallback);
    return url.origin;
  } catch {
    return fallback;
  }
}

export function getMetadataBase(): URL {
  return new URL(getSiteUrl());
}

interface PageMetadataInput {
  locale: Locale;
  title: string;
  description: string;
  /** Path after the locale segment, e.g. "" or "/create". */
  path: string;
}

export function buildPageMetadata({
  locale,
  title,
  description,
  path,
}: PageMetadataInput): Metadata {
  const canonical = `/${locale}${path}`;
  const languages: Record<string, string> = {};
  for (const loc of locales) {
    languages[loc] = `/${loc}${path}`;
  }
  languages["x-default"] = `/fa${path}`;

  return {
    metadataBase: getMetadataBase(),
    title,
    description,
    alternates: {
      canonical,
      languages,
    },
    openGraph: {
      type: "website",
      siteName: "WatchRoom",
      title,
      description,
      url: canonical,
      locale: locale === "fa" ? "fa_IR" : "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}
