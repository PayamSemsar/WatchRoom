import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Languages,
  LockKeyhole,
  MessagesSquare,
  MonitorPlay,
  Play,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/lib/i18n";
import { isLocale, locales, type Locale } from "@/lib/i18n/config";
import { buildPageMetadata, getSiteUrl } from "@/lib/seo";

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
  const m = getMessages(validLocale);
  return buildPageMetadata({
    locale: validLocale,
    title: m.meta.home.title,
    description: m.meta.home.description,
    path: "",
  });
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = getMessages(locale);
  const siteUrl = getSiteUrl();
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        name: "WatchRoom",
        url: `${siteUrl}/${locale}`,
        inLanguage: locale === "fa" ? "fa-IR" : "en",
        description: m.meta.description,
      },
      {
        "@type": "WebApplication",
        "@id": `${siteUrl}/#app`,
        name: "WatchRoom",
        applicationCategory: "EntertainmentApplication",
        operatingSystem: "Web",
        browserRequirements: "Requires JavaScript and a modern browser with WebRTC support",
        url: `${siteUrl}/${locale}`,
        description: m.meta.description,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        featureList: [
          m.features.sync.title,
          m.features.chat.title,
          m.features.call.title,
          m.features.private.title,
          m.features.bilingual.title,
        ],
      },
    ],
  };
  // Escape '<' so the JSON-LD can never close the script tag.
  const jsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  const features = [
    { icon: MonitorPlay, title: m.features.sync.title, description: m.features.sync.description },
    { icon: MessagesSquare, title: m.features.chat.title, description: m.features.chat.description },
    { icon: Video, title: m.features.call.title, description: m.features.call.description },
    { icon: LockKeyhole, title: m.features.private.title, description: m.features.private.description },
    { icon: Languages, title: m.features.bilingual.title, description: m.features.bilingual.description },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        // Static, build-time structured data; '<' is escaped above.
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-hero-radial"
        />
        <div className="container relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:py-28">
          <div className="animate-fade-up text-center lg:text-start">
            <Badge className="mb-5 gap-1.5 px-3 py-1">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {m.hero.badge}
            </Badge>
            <h1 className="font-display text-4xl font-extrabold leading-[1.15] tracking-tight xs:text-5xl sm:text-6xl lg:text-5xl xl:text-6xl 2xl:text-[4.15rem]">
              <span className="block">{m.hero.titleLine1}</span>
              <span className="block text-gradient">{m.hero.titleLine2}</span>
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg lg:mx-0">
              {m.hero.subtitle}
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 xs:flex-row xs:items-center lg:justify-start">
              <Button asChild size="lg" className="group">
                <Link href={`/${locale}/create`}>
                  <Play aria-hidden="true" className="fill-current" />
                  <span>{m.hero.createRoom}</span>
                  <ArrowRight
                    aria-hidden="true"
                    className="transition-transform duration-200 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                  />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href={`/${locale}/join`}>
                  <Users aria-hidden="true" />
                  <span>{m.hero.joinRoom}</span>
                </Link>
              </Button>
            </div>

            <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground/80 lg:justify-start">
              <ShieldCheck className="size-3.5 text-emerald-300" aria-hidden="true" />
              <span>{m.hero.noSignup}</span>
            </p>
          </div>

          {/* Decorative product preview */}
          <div className="relative mx-auto w-full max-w-lg animate-fade-up pb-24 [animation-delay:120ms] lg:max-w-none">
            <div className="glass-strong relative overflow-hidden p-3 sm:p-4">
              <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-violet-950 via-slate-900 to-cyan-950">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[radial-gradient(60%_60%_at_30%_20%,rgba(139,92,246,0.45),transparent_70%),radial-gradient(50%_50%_at_80%_80%,rgba(34,211,238,0.3),transparent_70%)]"
                />
                <div className="absolute start-3 top-3 flex items-center gap-2">
                  <Badge variant="danger" className="gap-1.5 bg-red-500/25 text-red-100">
                    <span className="size-1.5 animate-pulse rounded-full bg-red-400" aria-hidden="true" />
                    {m.hero.previewLive}
                  </Badge>
                  <Badge variant="muted" className="bg-slate-950/50">
                    <Users className="size-3" aria-hidden="true" />
                    {m.hero.previewMembers}
                  </Badge>
                </div>
                <div className="relative flex size-16 items-center justify-center rounded-full bg-white/10 backdrop-blur-md ring-1 ring-white/20 sm:size-20">
                  <Play className="ms-1 size-7 fill-white text-white sm:size-8" aria-hidden="true" />
                </div>
                <div className="absolute inset-x-3 bottom-3">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
                    <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 px-1 pt-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{m.hero.previewTitle}</p>
                  <p className="text-xs text-muted-foreground">{m.common.tagline}</p>
                </div>
                <div className="flex -space-x-2 rtl:space-x-reverse" aria-hidden="true">
                  {["from-violet-400 to-fuchsia-500", "from-cyan-400 to-blue-500", "from-amber-300 to-orange-500", "from-emerald-400 to-teal-500"].map(
                    (gradient) => (
                      <span
                        key={gradient}
                        className={`size-7 rounded-full border-2 border-slate-950 bg-gradient-to-br ${gradient}`}
                      />
                    ),
                  )}
                </div>
              </div>
            </div>

            <div className="glass absolute bottom-0 start-3 hidden w-56 p-3 text-start shadow-glass xs:block sm:-start-4 sm:w-64">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <MessagesSquare className="size-3.5 text-cyan-300" aria-hidden="true" />
                {m.features.chat.title}
              </div>
              <div className="space-y-1.5 text-xs">
                <p className="w-fit max-w-full rounded-xl rounded-es-sm bg-white/10 px-3 py-1.5">
                  {m.hero.previewChatLine1}
                </p>
                <p className="ms-auto w-fit max-w-full rounded-xl rounded-ee-sm bg-violet-500/30 px-3 py-1.5">
                  {m.hero.previewChatLine2}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="container py-16 sm:py-20" aria-labelledby="features-heading">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="features-heading" className="font-display text-2xl font-bold sm:text-3xl">
            {m.features.heading}
          </h2>
          <p className="mt-3 text-muted-foreground">{m.features.subheading}</p>
        </div>

        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <li
                key={feature.title}
                className="glass group p-5 transition-all duration-300 hover:-translate-y-1 hover:border-white/20 hover:bg-white/[0.07] sm:p-6"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <span className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/25 to-cyan-400/20 text-violet-200 ring-1 ring-white/10 transition-transform duration-300 group-hover:scale-110">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="text-base font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {feature.description}
                </p>
              </li>
            );
          })}

          <li className="relative hidden overflow-hidden rounded-2xl border border-violet-400/25 bg-gradient-to-br from-violet-600/25 via-fuchsia-600/15 to-cyan-500/20 p-6 backdrop-blur-xl lg:flex lg:flex-col lg:justify-between">
            <div>
              <h3 className="font-display text-xl font-bold">{m.home.ctaTitle}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{m.home.ctaSubtitle}</p>
            </div>
            <Button asChild variant="secondary" className="mt-6 w-fit">
              <Link href={`/${locale}/create`}>
                <Play aria-hidden="true" />
                {m.hero.createRoom}
              </Link>
            </Button>
          </li>
        </ul>
      </section>

      {/* Mobile CTA */}
      <section className="container pb-6 lg:hidden">
        <div className="rounded-2xl border border-violet-400/25 bg-gradient-to-br from-violet-600/25 via-fuchsia-600/15 to-cyan-500/20 p-6 text-center backdrop-blur-xl">
          <h2 className="font-display text-xl font-bold">{m.home.ctaTitle}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{m.home.ctaSubtitle}</p>
          <Button asChild className="mt-5 w-full xs:w-auto">
            <Link href={`/${locale}/create`}>
              <Play aria-hidden="true" />
              {m.hero.createRoom}
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
