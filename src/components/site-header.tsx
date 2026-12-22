"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, LogIn, Plus } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const { locale, messages } = useI18n();
  const pathname = usePathname();

  const links = [
    { href: `/${locale}`, label: messages.nav.home, icon: null },
    { href: `/${locale}/create`, label: messages.nav.create, icon: Plus },
    { href: `/${locale}/join`, label: messages.nav.join, icon: LogIn },
  ] as const;

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-slate-950/55 backdrop-blur-xl">
      <div className="container flex h-16 items-center justify-between gap-2">
        <Link
          href={`/${locale}`}
          aria-label={messages.a11y.homeLink}
          className="group flex shrink-0 items-center gap-2 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 shadow-glow transition-transform duration-300 group-hover:scale-105">
            <Clapperboard className="size-5 text-white" aria-hidden="true" />
          </span>
          <span className="text-base font-bold tracking-tight sm:text-lg">
            {messages.common.appName}
          </span>
        </Link>

        <nav aria-label={messages.a11y.mainNav} className="flex items-center gap-1 sm:gap-1.5">
          {links.map((link) => {
            const isActive =
              link.href === `/${locale}`
                ? pathname === `/${locale}`
                : pathname.startsWith(link.href);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                aria-label={Icon ? link.label : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:px-3",
                  isActive
                    ? "bg-white/10 text-foreground"
                    : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
                )}
              >
                {Icon ? <Icon className="size-4 sm:hidden" aria-hidden="true" /> : null}
                <span className={cn(Icon ? "hidden sm:inline" : "inline")}>{link.label}</span>
              </Link>
            );
          })}
          <div className="ms-1">
            <LanguageSwitcher />
          </div>
        </nav>
      </div>
    </header>
  );
}
