"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { History, Loader2, RefreshCw, SendHorizontal, TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { HostBadge } from "@/components/room/host-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  ChatHistoryStatus,
  ChatTimelineItem,
} from "@/hooks/use-room-realtime";
import { formatMessage, type Messages } from "@/lib/i18n";
import {
  MAX_CHAT_MESSAGE_LENGTH,
  type ChatSystemPayload,
  type ChatTypingPayload,
} from "@/lib/socket-types";
import { cn } from "@/lib/utils";

interface ChatPanelProps {
  idPrefix: string;
  chatItems: ChatTimelineItem[];
  historyStatus: ChatHistoryStatus;
  hasMoreHistory: boolean;
  isLoadingMore: boolean;
  connected: boolean;
  chatEnabled: boolean;
  currentUserId: string;
  hostId: string;
  typingUsers: ChatTypingPayload[];
  onSend: (content: string) => void;
  onLoadMore: () => boolean;
  onRetry: () => void;
  onTyping: () => void;
  onStopTyping: () => void;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function itemKey(item: ChatTimelineItem): string {
  return item.type === "message" ? `m:${item.id}` : `s:${item.id}`;
}

function initialOf(name: string): string {
  const chars = Array.from(name.trim());
  return (chars[0] ?? "?").toUpperCase();
}

function systemText(item: ChatSystemPayload, m: Messages): string {
  const name = item.actorName ?? "";
  switch (item.kind) {
    case "member_joined":
      return formatMessage(m.chat.system.memberJoined, { name });
    case "member_left":
      return formatMessage(m.chat.system.memberLeft, { name });
    case "host_changed":
      return formatMessage(m.chat.system.hostChanged, { name });
    case "room_closed":
      return m.chat.system.roomClosed;
  }
}

/** Live room chat: paginated history, composer, typing indicator and unread-safe scrolling. */
export function ChatPanel({
  idPrefix,
  chatItems,
  historyStatus,
  hasMoreHistory,
  isLoadingMore,
  connected,
  chatEnabled,
  currentUserId,
  hostId,
  typingUsers,
  onSend,
  onLoadMore,
  onRetry,
  onTyping,
  onStopTyping,
}: ChatPanelProps) {
  const { locale, messages: m } = useI18n();
  const [value, setValue] = useState("");

  const listRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const atBottomRef = useRef(true);
  const anchorRef = useRef<{ scrollTop: number; scrollHeight: number } | null>(null);
  const prevFirstRef = useRef<string | null>(null);
  const prevLastRef = useRef<string | null>(null);

  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );

  const inputId = `${idPrefix}-chat-input`;
  const counterId = `${idPrefix}-chat-counter`;

  const triggerLoadMore = useCallback((): void => {
    if (isLoadingMore) return;
    const el = listRef.current;
    if (!el) return;
    const anchor = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight };
    if (onLoadMore()) {
      anchorRef.current = anchor;
    }
  }, [isLoadingMore, onLoadMore]);

  const handleScroll = (): void => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottomRef.current = distance < 48;
    if (el.scrollTop < 80 && hasMoreHistory && !isLoadingMore && historyStatus === "ready") {
      triggerLoadMore();
    }
  };

  // Keep the newest message in view when the reader is at the bottom, and keep
  // the reading position when older messages are prepended at the top.
  useIsomorphicLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const firstItem = chatItems[0];
    const lastItem = chatItems[chatItems.length - 1];
    const firstKey = firstItem ? itemKey(firstItem) : null;
    const lastKey = lastItem ? itemKey(lastItem) : null;
    const firstChanged = firstKey !== prevFirstRef.current;
    const lastChanged = lastKey !== prevLastRef.current;
    const lastIsOwn =
      lastItem?.type === "message" && lastItem.userId === currentUserId;

    if (anchorRef.current && firstChanged) {
      el.scrollTop =
        el.scrollHeight - anchorRef.current.scrollHeight + anchorRef.current.scrollTop;
      anchorRef.current = null;
      atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    } else if (lastChanged && (atBottomRef.current || lastIsOwn)) {
      el.scrollTop = el.scrollHeight;
      atBottomRef.current = true;
    }

    prevFirstRef.current = firstKey;
    prevLastRef.current = lastKey;
  }, [chatItems, currentUserId]);

  // Auto-grow the textarea up to a small maximum height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [value]);

  const canSend = connected && chatEnabled;

  const submit = (): void => {
    const trimmed = value.trim();
    if (trimmed.length === 0 || !canSend) return;
    onSend(trimmed);
    setValue("");
    onStopTyping();
    textareaRef.current?.focus();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const singleTypingUser = typingUsers.length === 1 ? typingUsers[0] : undefined;
  const typingText = singleTypingUser
    ? formatMessage(m.chat.typingOne, { name: singleTypingUser.displayName })
    : typingUsers.length > 1
        ? formatMessage(m.chat.typingMany, { count: typingUsers.length })
        : null;

  const charCountText = formatMessage(m.chat.charCount, {
    count: value.length,
    max: MAX_CHAT_MESSAGE_LENGTH,
  });
  const nearLimit = value.length > MAX_CHAT_MESSAGE_LENGTH * 0.85;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {historyStatus === "loading" ? (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground"
          role="status"
          aria-busy="true"
        >
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          <span>{m.chat.loading}</span>
        </div>
      ) : historyStatus === "error" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <TriangleAlert className="size-6 text-amber-300" aria-hidden="true" />
          <p role="alert" className="text-sm text-muted-foreground">
            {m.chat.error}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            {m.chat.retry}
          </Button>
        </div>
      ) : (
        <div
          ref={listRef}
          onScroll={handleScroll}
          role="log"
          aria-label={m.chat.messageListLabel}
          aria-live="polite"
          aria-relevant="additions"
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3"
        >
          {hasMoreHistory ? (
            <div className="flex justify-center pb-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={triggerLoadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <History aria-hidden="true" />
                )}
                <span>{isLoadingMore ? m.chat.loadingOlder : m.chat.loadOlder}</span>
              </Button>
            </div>
          ) : null}

          {chatItems.length === 0 ? (
            <p className="flex h-full min-h-32 items-center justify-center px-4 text-center text-sm text-muted-foreground">
              {m.chat.empty}
            </p>
          ) : (
            chatItems.map((item) => {
              if (item.type === "system") {
                return (
                  <p key={itemKey(item)} className="text-center text-[11px] text-muted-foreground">
                    <span className="inline-block rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
                      {systemText(item, m)}
                    </span>
                  </p>
                );
              }
              const isOwn = item.userId === currentUserId;
              const isHostSender = item.userId === hostId;
              return (
                <div key={itemKey(item)} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ring-1 ring-white/10",
                      isOwn
                        ? "bg-cyan-500/20 text-cyan-100"
                        : "bg-violet-500/20 text-violet-100",
                    )}
                  >
                    {initialOf(item.displayName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                      <span className="font-medium text-foreground/90">
                        {item.displayName}
                      </span>
                      {isOwn ? (
                        <Badge variant="muted" className="px-1.5 py-0 text-[10px]">
                          {m.chat.you}
                        </Badge>
                      ) : null}
                      {isHostSender ? (
                        <HostBadge className="px-1.5 py-0 text-[10px]" />
                      ) : null}
                      <time
                        dateTime={new Date(item.createdAt).toISOString()}
                        className="text-[11px] text-muted-foreground"
                      >
                        {timeFormatter.format(item.createdAt)}
                      </time>
                    </div>
                    <p
                      dir="auto"
                      className={cn(
                        "mt-1 whitespace-pre-wrap break-words rounded-xl border px-3 py-2 text-sm leading-relaxed",
                        isOwn
                          ? "border-cyan-400/25 bg-cyan-500/10 text-foreground"
                          : "border-white/10 bg-white/[0.04] text-foreground/95",
                      )}
                    >
                      {item.content}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {historyStatus === "ready" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          noValidate
          className="border-t border-white/10 bg-slate-950/30 p-3"
        >
          <p
            aria-live="polite"
            className={cn(
              "mb-1.5 flex items-center gap-1 text-xs text-cyan-200/90",
              typingText ? "min-h-4" : "sr-only",
            )}
          >
            {typingText ? (
              <>
                <span className="inline-flex gap-0.5" aria-hidden="true">
                  <span className="size-1 animate-pulse rounded-full bg-cyan-300" />
                  <span className="size-1 animate-pulse rounded-full bg-cyan-300 [animation-delay:150ms]" />
                  <span className="size-1 animate-pulse rounded-full bg-cyan-300 [animation-delay:300ms]" />
                </span>
                <span>{typingText}</span>
              </>
            ) : (
              ""
            )}
          </p>
          <div className="flex items-end gap-2">
            <label htmlFor={inputId} className="sr-only">
              {m.chat.inputLabel}
            </label>
            <textarea
              ref={textareaRef}
              id={inputId}
              rows={1}
              dir="auto"
              value={value}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              disabled={!canSend}
              placeholder={
                !chatEnabled
                  ? m.chat.disabled
                  : connected
                    ? m.chat.placeholder
                    : m.chat.offline
              }
              aria-describedby={counterId}
              onChange={(event) => {
                const next = event.target.value;
                setValue(next);
                if (!chatEnabled) return;
                if (next.trim().length > 0) onTyping();
                else onStopTyping();
              }}
              onKeyDown={handleKeyDown}
              className="min-h-[42px] max-h-28 flex-1 resize-none rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!canSend || value.trim().length === 0}
              aria-label={m.chat.send}
              title={m.chat.send}
              className="shrink-0"
            >
              <SendHorizontal className="rtl:-scale-x-100" aria-hidden="true" />
            </Button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate">
              {!chatEnabled ? m.chat.disabled : connected ? m.chat.hint : m.chat.offline}
            </span>
            <span
              id={counterId}
              className={cn("shrink-0 tabular-nums", nearLimit ? "text-amber-300" : undefined)}
            >
              {charCountText}
            </span>
          </div>
        </form>
      ) : null}
    </div>
  );
}
