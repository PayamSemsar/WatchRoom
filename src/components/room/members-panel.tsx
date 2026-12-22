"use client";

import { Check, Loader2, UserRoundX, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { HostBadge } from "@/components/room/host-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMessage } from "@/lib/i18n";
import type { MemberPayload } from "@/lib/socket-types";
import { cn } from "@/lib/utils";

interface MembersPanelProps {
  members: MemberPayload[];
  membersLoaded: boolean;
  currentUserId: string;
  hostId: string;
  /** True only for the host: shows approve/reject controls for pending guests. */
  canManage: boolean;
  busyUserId: string | null;
  onApprove: (userId: string) => void;
  onReject: (userId: string) => void;
}

function initialOf(name: string): string {
  const chars = Array.from(name.trim());
  return (chars[0] ?? "?").toUpperCase();
}

/** Room member list with live online/offline presence and host badge. */
export function MembersPanel({
  members,
  membersLoaded,
  currentUserId,
  hostId,
  canManage,
  busyUserId,
  onApprove,
  onReject,
}: MembersPanelProps) {
  const { messages: m } = useI18n();

  if (!membersLoaded) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground"
        role="status"
        aria-busy="true"
      >
        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
        <span>{m.members.loading}</span>
      </div>
    );
  }

  const onlineCount = members.filter((member) => member.online).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-xs text-muted-foreground">
        <span>{formatMessage(m.members.summary, { online: onlineCount, total: members.length })}</span>
      </div>

      {members.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
          <UserRoundX className="size-5" aria-hidden="true" />
          <span>{m.members.empty}</span>
        </div>
      ) : (
        <ul
          aria-label={m.members.listLabel}
          className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-3"
        >
          {members.map((member) => {
            const isYou = member.userId === currentUserId;
            const isHost = member.userId === hostId || member.role === "HOST";
            return (
              <li
                key={member.userId}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3 py-2.5",
                  isYou
                    ? "border-cyan-400/20 bg-cyan-500/[0.07]"
                    : "border-white/10 bg-white/[0.03]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ring-white/10",
                    isHost
                      ? "bg-amber-500/20 text-amber-100"
                      : isYou
                        ? "bg-cyan-500/20 text-cyan-100"
                        : "bg-violet-500/20 text-violet-100",
                  )}
                >
                  {initialOf(member.displayName)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{member.displayName}</span>
                    {isHost ? <HostBadge className="px-1.5 py-0 text-[10px]" /> : null}
                    {isYou ? (
                      <Badge variant="muted" className="px-1.5 py-0 text-[10px]">
                        {m.members.you}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        member.online
                          ? "bg-emerald-400"
                          : member.pending
                            ? "bg-amber-400"
                            : "bg-slate-500",
                      )}
                    />
                    {member.online
                      ? m.members.online
                      : member.pending
                        ? m.members.pending
                        : m.members.offline}
                  </p>
                </div>
                {member.pending && canManage && !isHost ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-8 px-2.5 text-xs"
                      disabled={busyUserId === member.userId}
                      onClick={() => onApprove(member.userId)}
                      aria-label={formatMessage(m.members.approveAria, {
                        name: member.displayName,
                      })}
                    >
                      {busyUserId === member.userId ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="size-3.5" aria-hidden="true" />
                      )}
                      <span>{m.members.approve}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs text-red-200 hover:bg-red-500/10 hover:text-red-100"
                      disabled={busyUserId === member.userId}
                      onClick={() => onReject(member.userId)}
                      aria-label={formatMessage(m.members.rejectAria, {
                        name: member.displayName,
                      })}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      <span>{m.members.reject}</span>
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
