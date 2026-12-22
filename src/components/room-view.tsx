"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Ban,
  CalendarDays,
  Check,
  Copy,
  Crown,
  DoorOpen,
  KeyRound,
  Loader2,
  LogOut,
  MessagesSquare,
  MonitorPlay,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { useI18n } from "@/components/i18n-provider";
import { HostBadge } from "@/components/room/host-badge";
import { RoomCall } from "@/components/room/room-call";
import { RoomSettingsSheet } from "@/components/room/room-settings-sheet";
import { RoomSidebar, type SidebarTab } from "@/components/room/room-sidebar";
import { VideoPlayer } from "@/components/room/video-player";
import { VideoSourceForm } from "@/components/room/video-source-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useRoomRealtime } from "@/hooks/use-room-realtime";
import type { CloseRoomSuccess, LeaveRoomSuccess } from "@/lib/api-types";
import { postJson } from "@/lib/client-api";
import type { Messages } from "@/lib/i18n";
import type {
  RoomErrorCode,
  RoomSettingsPayload,
  VideoStatePayload,
} from "@/lib/socket-types";

export interface RoomViewData {
  roomCode: string;
  title: string | null;
  settings: RoomSettingsPayload;
  hostId: string;
  hostName: string;
  hasPassword: boolean;
  isActive: boolean;
  memberCount: number;
  maxMembers: number;
  createdAtLabel: string;
}

interface RoomViewProps {
  room: RoomViewData;
  currentUser: { id: string; displayName: string; role: "HOST" | "MEMBER" };
  shareUrl: string;
  socketUrl: string | null;
  initialVideo: VideoStatePayload;
}

function roomErrorMessage(code: RoomErrorCode, m: Messages): string {
  switch (code) {
    case "forbidden":
      return m.room.errors.forbidden;
    case "rate_limited":
      return m.room.errors.rateLimited;
    case "room_closed":
      return m.room.errors.roomClosed;
    default:
      return m.room.errors.actionFailed;
  }
}

function chatErrorMessage(code: RoomErrorCode, m: Messages): string {
  switch (code) {
    case "rate_limited":
      return m.chat.errors.rateLimited;
    case "invalid_input":
      return m.chat.errors.invalid;
    case "room_closed":
      return m.room.errors.roomClosed;
    case "not_a_member":
      return m.chat.errors.notMember;
    case "chat_disabled":
      return m.chat.errors.chatDisabled;
    default:
      return m.chat.errors.sendFailed;
  }
}

/** True on wide screens where the sidebar column is always visible. */
function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = (): void => setIsDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isDesktop;
}

export function RoomView({
  room,
  currentUser,
  shareUrl,
  socketUrl,
  initialVideo,
}: RoomViewProps) {
  const { locale, messages: m } = useI18n();
  const [hasLeft, setHasLeft] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [closedLocally, setClosedLocally] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SidebarTab>("chat");
  const isDesktop = useIsDesktop();

  // Once the user leaves (or closes the room) the realtime connection is
  // dropped so the presence count of the remaining members stays accurate.
  const rt = useRoomRealtime({
    socketUrl: hasLeft || closedLocally ? null : socketUrl,
    roomCode: room.roomCode,
    userId: currentUser.id,
    initialTitle: room.title,
    initialSettings: room.settings,
    initialHostId: room.hostId,
    initialHostName: room.hostName,
    initialVideo,
    initialOnline: room.memberCount,
  });

  const prevHostIdRef = useRef(rt.hostId);
  const closedNotifiedRef = useRef(false);
  const isClosed = rt.roomClosed || closedLocally || !room.isActive;

  // Notify when the host changes (for example after the old host left).
  useEffect(() => {
    if (prevHostIdRef.current === rt.hostId) return;
    prevHostIdRef.current = rt.hostId;
    if (rt.hostId === currentUser.id) {
      toast.success(m.room.promotedToast);
    } else {
      toast.info(m.room.hostChangedToast);
    }
  }, [rt.hostId, currentUser.id, m.room.promotedToast, m.room.hostChangedToast]);

  useEffect(() => {
    if (isClosed && !closedNotifiedRef.current) {
      closedNotifiedRef.current = true;
      if (!hasLeft) toast.info(m.room.closedToast);
    }
  }, [isClosed, hasLeft, m.room.closedToast]);

  useEffect(() => {
    const error = rt.lastError;
    if (!error) return;
    toast.error(roomErrorMessage(error.code, m));
  }, [rt.lastError, m]);

  useEffect(() => {
    const error = rt.lastChatError;
    if (!error || error.context !== "send") return;
    toast.error(chatErrorMessage(error.code, m));
  }, [rt.lastChatError, m]);

  // Unread messages count only while the chat is not visible (mobile sheet
  // closed, or the members tab is open). The desktop sidebar is always visible.
  useEffect(() => {
    rt.setChatSeen(isDesktop || (sheetOpen && activeTab === "chat"));
  }, [isDesktop, sheetOpen, activeTab, rt.setChatSeen]);

  const handleLeave = async (): Promise<void> => {
    setIsLeaving(true);
    const result = await postJson<LeaveRoomSuccess>(
      `/api/rooms/${encodeURIComponent(room.roomCode)}/leave`,
      {},
    );
    setIsLeaving(false);

    if (!result.ok) {
      toast.error(m.room.errors.actionFailed);
      return;
    }
    setHasLeft(true);
    toast.success(m.room.leftToast);
  };

  const handleMemberDecision = async (memberId: string, approve: boolean): Promise<void> => {
    setMemberBusyId(memberId);
    const action = approve ? "approve" : "reject";
    const result = await postJson<{ changed: boolean }>(
      `/api/rooms/${encodeURIComponent(room.roomCode)}/members/${encodeURIComponent(memberId)}/${action}`,
      {},
    );
    setMemberBusyId(null);
    if (!result.ok) {
      toast.error(
        result.error === "forbidden" ? m.room.errors.forbidden : m.members.decisionFailed,
      );
      return;
    }
    rt.resolveMemberPending(memberId);
  };

  const handleClose = async (): Promise<void> => {
    setIsClosing(true);
    const result = await postJson<CloseRoomSuccess>(
      `/api/rooms/${encodeURIComponent(room.roomCode)}/close`,
      {},
    );
    setIsClosing(false);

    if (!result.ok) {
      toast.error(
        result.error === "forbidden" ? m.room.errors.forbidden : m.room.errors.actionFailed,
      );
      return;
    }
    closedNotifiedRef.current = true;
    setClosedLocally(true);
    toast.success(m.room.closedToast);
  };

  if (hasLeft) {
    return (
      <div className="glass-strong mx-auto flex max-w-md animate-fade-up flex-col items-center p-8 text-center">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-200 ring-1 ring-white/10">
          <Check className="size-7" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-bold">{m.room.leftTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{m.room.leftSubtitle}</p>
        <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
          <Button asChild className="flex-1">
            <Link href={`/${locale}/join?room=${room.roomCode}`}>
              <DoorOpen aria-hidden="true" />
              {m.room.rejoin}
            </Link>
          </Button>
          <Button asChild variant="secondary" className="flex-1">
            <Link href={`/${locale}`}>{m.common.backHome}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (isClosed) {
    return (
      <div className="glass-strong mx-auto flex max-w-md animate-fade-up flex-col items-center p-8 text-center">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-200 ring-1 ring-red-400/30">
          <Ban className="size-7" aria-hidden="true" />
        </span>
        <h1 className="font-display text-2xl font-bold">{m.room.closedTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{m.room.closedSubtitle}</p>
        <Button asChild variant="secondary" className="mt-6">
          <Link href={`/${locale}`}>{m.common.backHome}</Link>
        </Button>
      </div>
    );
  }

  const socketBadge =
    rt.status === "connected"
      ? { variant: "success" as const, label: m.room.socketConnected, icon: Wifi }
      : rt.status === "connecting"
        ? { variant: "muted" as const, label: m.room.socketConnecting, icon: Loader2 }
        : { variant: "warning" as const, label: m.room.socketDisconnected, icon: WifiOff };
  const SocketIcon = socketBadge.icon;

  return (
    <div className="space-y-6">
      {/* Room header */}
      <div className="glass-strong animate-fade-up p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{m.room.statusActive}</Badge>
              <Badge variant="muted">
                <Users className="size-3" aria-hidden="true" />
                {m.room.memberCount.replace("{count}", String(rt.online))}
              </Badge>
              {room.hasPassword ? (
                <Badge variant="warning">
                  <KeyRound className="size-3" aria-hidden="true" />
                  {m.room.passwordProtected}
                </Badge>
              ) : null}
              <Badge variant={socketBadge.variant}>
                <SocketIcon
                  className={rt.status === "connecting" ? "size-3 animate-spin" : "size-3"}
                  aria-hidden="true"
                />
                {socketBadge.label}
              </Badge>
            </div>
            <h1 className="break-words font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {rt.title ?? m.room.title}
            </h1>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <Crown className="size-4 text-amber-300" aria-hidden="true" />
                <span>{m.room.host}:</span>
                <span className="font-medium text-foreground/90">{rt.hostName}</span>
                <HostBadge />
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-4" aria-hidden="true" />
                <span>{m.room.you}:</span>
                <span className="font-medium text-foreground/90">{currentUser.displayName}</span>
              </span>
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:shrink-0">
            {rt.isHost ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSettingsOpen(true)}
                className="w-full sm:w-auto"
              >
                <Settings aria-hidden="true" />
                <span>{m.room.settings.button}</span>
              </Button>
            ) : null}
            {rt.isHost ? (
              <Button
                type="button"
                variant="destructive"
                onClick={handleClose}
                disabled={isClosing}
                className="w-full sm:w-auto"
              >
                {isClosing ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Ban aria-hidden="true" />
                )}
                <span>{isClosing ? m.room.closingRoom : m.room.closeRoom}</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              onClick={handleLeave}
              disabled={isLeaving}
              className="w-full sm:w-auto"
            >
              {isLeaving ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <LogOut aria-hidden="true" className="rtl:rotate-180" />
              )}
              <span>{isLeaving ? m.room.leaving : m.room.leaveRoom}</span>
            </Button>
          </div>
        </div>

        {/* Share link */}
        <div className="mt-5 rounded-xl border border-white/10 bg-slate-950/40 p-3 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">{m.create.shareLink}</p>
              <p
                dir="ltr"
                className="truncate rounded-lg bg-white/5 px-3 py-2 text-start font-mono text-xs text-foreground/90 sm:text-sm"
              >
                {shareUrl}
              </p>
            </div>
            <CopyButton
              value={shareUrl}
              label={m.common.copyLink}
              copiedLabel={m.common.copied}
              ariaLabel={m.a11y.copyLinkLabel}
              variant="secondary"
              className="shrink-0"
            />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            {m.room.shareHint}
          </p>
        </div>
      </div>

      {/* Info cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="animate-fade-up [animation-delay:60ms]">
          <CardContent className="flex items-center gap-3 p-4 sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-200 ring-1 ring-white/10">
              <Copy className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{m.room.roomIdLabel}</p>
              <p dir="ltr" className="truncate text-start font-mono text-sm font-semibold tracking-wider">
                {room.roomCode}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="animate-fade-up [animation-delay:120ms]">
          <CardContent className="flex items-center gap-3 p-4 sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-200 ring-1 ring-white/10">
              <Users className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{m.room.members}</p>
              <p className="truncate text-sm font-semibold">
                {m.room.memberCount.replace("{count}", String(rt.online))}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="animate-fade-up [animation-delay:180ms]">
          <CardContent className="flex items-center gap-3 p-4 sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-200 ring-1 ring-white/10">
              <CalendarDays className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{m.room.createdAt}</p>
              <p className="truncate text-sm font-semibold">{room.createdAtLabel}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Video (≈70%) + sidebar (≈30%). Grid columns follow the document direction,
          so in RTL the video column moves to the right automatically. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] lg:items-start">
        <div className="min-w-0 space-y-4">
          <RoomCall
            rt={rt}
            currentUserId={currentUser.id}
            currentDisplayName={currentUser.displayName}
            hostId={rt.hostId}
            allowMic={rt.settings.allowMic}
            allowCamera={rt.settings.allowCamera}
          />

          <Card className="animate-fade-up [animation-delay:240ms]">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <MonitorPlay className="size-4 text-violet-300" aria-hidden="true" />
                {m.room.playerTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <VideoPlayer
                video={rt.video}
                isHost={rt.isHost}
                allowControl={rt.settings.allowMemberControl}
                connected={rt.status === "connected"}
                clockOffset={rt.clockOffset}
                getServerNow={rt.getServerNow}
                requestPlay={rt.play}
                requestPause={rt.pause}
                requestSeek={rt.seek}
              />
              {rt.isHost ? (
                <VideoSourceForm
                  currentUrl={rt.video.videoUrl}
                  disabled={rt.status !== "connected"}
                  onLoad={rt.loadVideo}
                />
              ) : null}
            </CardContent>
          </Card>

          {/* Mobile: sidebar opens as a bottom sheet */}
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-between lg:hidden"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
          >
            <span className="flex items-center gap-2">
              <MessagesSquare className="size-4" aria-hidden="true" />
              {m.room.sidebarOpen}
            </span>
            <span className="flex items-center gap-1.5">
              {rt.unreadCount > 0 ? (
                <Badge variant="default" className="min-w-5 justify-center px-1.5 py-0 text-[11px] tabular-nums">
                  <span aria-hidden="true">{rt.unreadCount}</span>
                  <span className="sr-only">
                    {m.chat.unreadAria.replace("{count}", String(rt.unreadCount))}
                  </span>
                </Badge>
              ) : null}
              <Badge variant="muted">
                {m.room.memberCount.replace("{count}", String(rt.online))}
              </Badge>
            </span>
          </Button>
        </div>

        <aside
          className="hidden min-w-0 lg:flex lg:sticky lg:top-4 lg:h-[min(72vh,680px)]"
          aria-label={m.room.sidebarTitle}
        >
          <RoomSidebar
            idPrefix="desktop"
            className="h-full w-full"
            activeTab={activeTab}
            onTabChange={setActiveTab}
            online={rt.online}
            currentUserId={currentUser.id}
            hostId={rt.hostId}
            chatItems={rt.chatItems}
            historyStatus={rt.historyStatus}
            hasMoreHistory={rt.hasMoreHistory}
            isLoadingMore={rt.isLoadingMore}
            connected={rt.status === "connected"}
            chatEnabled={rt.settings.allowChat}
            typingUsers={rt.typingUsers}
            members={rt.members}
            membersLoaded={rt.membersLoaded}
            canManageMembers={rt.isHost}
            busyMemberId={memberBusyId}
            onApproveMember={(id) => void handleMemberDecision(id, true)}
            onRejectMember={(id) => void handleMemberDecision(id, false)}
            onSend={rt.sendMessage}
            onLoadMore={rt.loadMoreHistory}
            onRetryHistory={rt.retryHistory}
            onTyping={rt.notifyTyping}
            onStopTyping={rt.stopTyping}
          />
        </aside>
      </div>

      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground/80">
        <ShieldCheck className="size-3.5 text-emerald-300" aria-hidden="true" />
        {m.room.privateNote}
      </p>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent closeLabel={m.room.closeSidebar}>
          <SheetHeader>
            <SheetTitle>{m.room.sidebarTitle}</SheetTitle>
            <SheetDescription className="sr-only">{m.room.sidebarOpen}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-5 pt-2">
            <RoomSidebar
              idPrefix="mobile"
              className="h-[62dvh] max-h-full"
              activeTab={activeTab}
              onTabChange={setActiveTab}
              online={rt.online}
              currentUserId={currentUser.id}
              hostId={rt.hostId}
              chatItems={rt.chatItems}
              historyStatus={rt.historyStatus}
              hasMoreHistory={rt.hasMoreHistory}
              isLoadingMore={rt.isLoadingMore}
              connected={rt.status === "connected"}
              chatEnabled={rt.settings.allowChat}
              typingUsers={rt.typingUsers}
              members={rt.members}
              membersLoaded={rt.membersLoaded}
              canManageMembers={rt.isHost}
              busyMemberId={memberBusyId}
              onApproveMember={(id) => void handleMemberDecision(id, true)}
              onRejectMember={(id) => void handleMemberDecision(id, false)}
              onSend={rt.sendMessage}
              onLoadMore={rt.loadMoreHistory}
              onRetryHistory={rt.retryHistory}
              onTyping={rt.notifyTyping}
              onStopTyping={rt.stopTyping}
            />
          </div>
        </SheetContent>
      </Sheet>

      {rt.isHost ? (
        <RoomSettingsSheet
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          roomCode={room.roomCode}
          title={rt.title}
          settings={rt.settings}
          onSaved={(meta) => {
            rt.applyRoomMeta(meta);
            setSettingsOpen(false);
            toast.success(m.room.settings.savedToast);
          }}
        />
      ) : null}
    </div>
  );
}
