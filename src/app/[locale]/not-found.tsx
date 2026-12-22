"use client";

import Link from "next/link";
import { Compass } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

export default function LocaleNotFound() {
  const { locale, messages } = useI18n();

  return (
    <section className="container flex flex-col items-center justify-center py-24 text-center">
      <div className="glass-strong flex max-w-md flex-col items-center p-8">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-200 ring-1 ring-white/10">
          <Compass className="size-7" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-bold">{messages.notFound.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{messages.notFound.subtitle}</p>
        <Button asChild className="mt-6">
          <Link href={`/${locale}`}>{messages.notFound.home}</Link>
        </Button>
      </div>
    </section>
  );
}
