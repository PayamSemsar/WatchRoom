"use client";

import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

/** Route-level error boundary for localized pages (keeps header/footer). */
export default function LocaleError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { locale, messages } = useI18n();

  return (
    <section className="container flex flex-col items-center justify-center py-24 text-center">
      <div className="glass-strong flex max-w-md flex-col items-center p-8" role="alert">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30">
          <TriangleAlert className="size-7" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-bold">{messages.error.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{messages.error.subtitle}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button type="button" onClick={reset}>
            <RotateCcw aria-hidden="true" />
            {messages.error.retry}
          </Button>
          <Button asChild variant="secondary">
            <Link href={`/${locale}`}>{messages.common.backHome}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
