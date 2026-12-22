"use client";

import { useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { MessagesSquare, Users } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { ChatPanel } from "@/components/room/chat-panel";
import { MembersPanel } from "@/components/room/members-panel";
import { Card } from "@/components/ui/card";
import type {
  ChatHistoryStatus,
  ChatTimelineItem,
} from "@/hooks/use-room-realtime";
import type {
  ChatTypingPayload,
  MemberPayload,
} from "@/lib/socket-types";
import { cn } from "@/lib/utils";

export type SidebarTab = "chat" | "members";

interface RoomSidebarProps {
  idPrefix: string;
  className?: string;
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  online: number;
  currentUserId: string;
  hostId: string;
  chatItems: ChatTimelineItem[];
  historyStatus: ChatHistoryStatus;
  hasMoreHistory: boolean;
  isLoadingMore: boolean;
  connected: boolean;
  chatEnabled: boolean;
  typingUsers: ChatTypingPayload[];
  members: MemberPayload[];
  membersLoaded: boolean;
  canManageMembers: boolean;
  busyMemberId: string | null;
  onApproveMember: (userId: string) => void;
  onRejectMember: (userId: string) => void;
  onSend: (content: string) => void;
  onLoadMore: () => boolean;
  onRetryHistory: () => void;
  onTyping: () => void;
  onStopTyping: () => void;
}

/** Sidebar with Chat and Members tabs. Used on desktop and inside the mobile sheet. */
export function RoomSidebar({
  idPrefix,
  className,
  activeTab,
  onTabChange,
  online,
  currentUserId,
  hostId,
  chatItems,
  historyStatus,
  hasMoreHistory,
  isLoadingMore,
  connected,
  chatEnabled,
  typingUsers,
  members,
  membersLoaded,
  canManageMembers,
  busyMemberId,
  onApproveMember,
  onRejectMember,
  onSend,
  onLoadMore,
  onRetryHistory,
  onTyping,
  onStopTyping,
}: RoomSidebarProps) {
  const { messages: m, dir } = useI18n();
  const order: SidebarTab[] = ["chat", "members"];
  const tabRefs = useRef<Partial<Record<SidebarTab, HTMLButtonElement | null>>>({});

  const tabs: { id: SidebarTab; label: string; icon: typeof MessagesSquare }[] = [
    { id: "chat", label: m.chat.tabChat, icon: MessagesSquare },
    { id: "members", label: m.chat.tabMembers, icon: Users },
  ];

  const handleTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    current: SidebarTab,
  ): void => {
    const index = order.indexOf(current);
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = dir === "rtl" ? index - 1 : index + 1;
    else if (event.key === "ArrowLeft") nextIndex = dir === "rtl" ? index + 1 : index - 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = order.length - 1;
    else return;

    event.preventDefault();
    nextIndex = (nextIndex + order.length) % order.length;
    const next = order[nextIndex];
    if (!next) return;
    onTabChange(next);
    requestAnimationFrame(() => tabRefs.current[next]?.focus());
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden border-white/10 bg-slate-950/40">
        <div className="shrink-0 border-b border-white/10 p-3">
          <div
            role="tablist"
            aria-label={m.chat.tabsLabel}
            className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  ref={(node) => {
                    tabRefs.current[tab.id] = node;
                  }}
                  id={`${idPrefix}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${idPrefix}-panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onTabChange(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                  className={cn(
                    "flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "bg-gradient-to-br from-violet-500/80 to-fuchsia-500/70 text-white shadow-glow"
                      : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.id === "members" ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-[10px] tabular-nums",
                        selected ? "bg-black/25 text-white" : "bg-white/10 text-muted-foreground",
                      )}
                    >
                      {online}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div
          id={`${idPrefix}-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-${activeTab}`}
          className="flex min-h-0 flex-1 flex-col"
        >
          {activeTab === "chat" ? (
            <ChatPanel
              idPrefix={idPrefix}
              chatItems={chatItems}
              historyStatus={historyStatus}
              hasMoreHistory={hasMoreHistory}
              isLoadingMore={isLoadingMore}
              connected={connected}
              chatEnabled={chatEnabled}
              currentUserId={currentUserId}
              hostId={hostId}
              typingUsers={typingUsers}
              onSend={onSend}
              onLoadMore={onLoadMore}
              onRetry={onRetryHistory}
              onTyping={onTyping}
              onStopTyping={onStopTyping}
            />
          ) : (
            <MembersPanel
              members={members}
              membersLoaded={membersLoaded}
              currentUserId={currentUserId}
              hostId={hostId}
              canManage={canManageMembers}
              busyUserId={busyMemberId}
              onApprove={onApproveMember}
              onReject={onRejectMember}
            />
          )}
        </div>
      </Card>
    </div>
  );
}
