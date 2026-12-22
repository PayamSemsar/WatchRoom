import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { CreateRoomForm } from "@/components/create-room-form";
import { getMessages } from "@/lib/i18n";
import { isLocale, locales, type Locale } from "@/lib/i18n/config";
import { buildPageMetadata } from "@/lib/seo";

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
    title: m.meta.create.title,
    description: m.meta.create.description,
    path: "/create",
  });
}

export default async function CreatePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = getMessages(locale);

  return (
    <section className="container flex flex-col items-center py-10 sm:py-16">
      <div className="mb-8 max-w-xl text-center">
        <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-100">
          <Sparkles className="size-3.5" aria-hidden="true" />
          {m.common.appName}
        </span>
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
          <span className="text-gradient">{m.create.title}</span>
        </h1>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">{m.create.subtitle}</p>
      </div>
      <div className="w-full max-w-lg">
        <CreateRoomForm />
      </div>
    </section>
  );
}
