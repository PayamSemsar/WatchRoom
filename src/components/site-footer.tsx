"use client";

import Link from "next/link";
import { Clapperboard, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { formatMessage } from "@/lib/i18n";

export function SiteFooter() {
  const { locale, messages } = useI18n();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 border-t border-white/[0.06] bg-slate-950/40 backdrop-blur-xl">
      <div className="container flex flex-col gap-8 py-10 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm space-y-3">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400">
              <Clapperboard className="size-4 text-white" aria-hidden="true" />
            </span>
            <span className="font-bold">{messages.common.appName}</span>
          </div>
          <p className="text-sm text-muted-foreground">{messages.footer.tagline}</p>
          <p className="flex items-start gap-2 text-xs text-muted-foreground/80">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <span>{messages.footer.privacyNote}</span>
          </p>
        </div>

        <nav aria-label={messages.footer.linksHeading} className="flex flex-col gap-2 text-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
            {messages.footer.linksHeading}
          </span>
          <Link
            href={`/${locale}`}
            className="text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline"
          >
            {messages.nav.home}
          </Link>
          <Link
            href={`/${locale}/create`}
            className="text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline"
          >
            {messages.nav.create}
          </Link>
          <Link
            href={`/${locale}/join`}
            className="text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline"
          >
            {messages.nav.join}
          </Link>
        </nav>
      </div>

      <div className="border-t border-white/[0.06]">
        <div className="container py-5 text-center text-xs text-muted-foreground/80">
          {formatMessage(messages.footer.rights, { year })}
        </div>
      </div>
    </footer>
  );
}
