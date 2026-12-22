"use client";

import { Crown } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Small host badge shown next to the host's display name. */
export function HostBadge({ className }: { className?: string }) {
  const { messages } = useI18n();
  return (
    <Badge variant="default" className={cn("gap-1 px-2 py-0.5 text-[11px]", className)}>
      <Crown className="size-3 text-amber-300" aria-hidden="true" />
      {messages.room.host}
    </Badge>
  );
}
