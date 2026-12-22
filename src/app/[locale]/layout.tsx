import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import "../globals.css";
import { I18nProvider } from "@/components/i18n-provider";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { getMessages } from "@/lib/i18n";
import { directionFor, isLocale, locales, type Locale } from "@/lib/i18n/config";
import { getMetadataBase } from "@/lib/seo";

// Fonts are bundled locally (no external CDN).
const vazirmatn = localFont({
  src: [
    { path: "../fonts/Vazirmatn-Arabic.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/Vazirmatn-Latin.woff2", weight: "100 900", style: "normal" },
  ],
  variable: "--font-vazir",
  display: "swap",
});

const inter = localFont({
  src: [
    { path: "../fonts/Inter-Latin.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/Inter-LatinExt.woff2", weight: "100 900", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#090b14",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export function generateStaticParams(): { locale: Locale }[] {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const validLocale: Locale = isLocale(locale) ? locale : "fa";
  const messages = getMessages(validLocale);
  return {
    metadataBase: getMetadataBase(),
    title: {
      default: messages.meta.title,
      template: `%s`,
    },
    description: messages.meta.description,
    applicationName: "WatchRoom",
    icons: {
      icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const messages = getMessages(locale);
  const dir = directionFor(locale);

  return (
    <html lang={locale} dir={dir} className={`${vazirmatn.variable} ${inter.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <I18nProvider locale={locale} messages={messages}>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-violet-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
          >
            {messages.a11y.skipToContent}
          </a>
          <SiteHeader />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <SiteFooter />
          <Toaster />
        </I18nProvider>
      </body>
    </html>
  );
}
