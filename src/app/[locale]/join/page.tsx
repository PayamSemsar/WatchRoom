import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Users } from "lucide-react";
import { JoinRoomForm } from "@/components/join-room-form";
import { Skeleton } from "@/components/ui/skeleton";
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
    title: m.meta.join.title,
    description: m.meta.join.description,
    path: "/join",
  });
}

export default async function JoinPage({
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
        <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-100">
          <Users className="size-3.5" aria-hidden="true" />
          {m.common.appName}
        </span>
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
          <span className="text-gradient">{m.join.title}</span>
        </h1>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">{m.join.subtitle}</p>
      </div>
      <div className="w-full max-w-lg">
        <Suspense
          fallback={
            <div className="glass space-y-4 p-6" aria-label={m.common.loading} role="status">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          }
        >
          <JoinRoomForm />
        </Suspense>
      </div>
    </section>
  );
}
