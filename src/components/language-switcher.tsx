"use client";

import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Globe, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/components/i18n-provider";
import { LOCALE_COOKIE, otherLocale, locales } from "@/lib/i18n/config";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function LanguageSwitcher() {
  const { locale, messages } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const target = otherLocale(locale);

  const handleSwitch = (): void => {
    // Persist in cookie (read by middleware and the server layout) and localStorage.
    document.cookie = `${LOCALE_COOKIE}=${target}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    try {
      window.localStorage.setItem("watchroom.locale", target);
    } catch {
      // Ignore storage errors.
    }

    const segments = pathname.split("/");
    if (segments[1] && (locales as readonly string[]).includes(segments[1])) {
      segments[1] = target;
    } else {
      segments.splice(1, 0, target);
    }
    const nextPath = segments.join("/") || `/${target}`;

    startTransition(() => {
      router.push(nextPath);
      router.refresh();
    });
  };

  const ariaLabel =
    target === "en" ? messages.a11y.switchToEnglish : messages.a11y.switchToPersian;

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={handleSwitch}
      disabled={isPending}
      aria-label={ariaLabel}
      title={ariaLabel}
      className="h-9 gap-1.5 px-3"
    >
      {isPending ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : (
        <Globe aria-hidden="true" />
      )}
      <span aria-hidden="true">{messages.nav.switchLanguage}</span>
    </Button>
  );
}
