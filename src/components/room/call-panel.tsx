"use client";

import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  Video,
  VideoOff,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { HostBadge } from "@/components/room/host-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMessage } from "@/lib/i18n";
import type {
  CallMedia,
  CallParticipantPayload,
} from "@/lib/socket-types";
import { cn } from "@/lib/utils";

interface CallPanelProps {
  participants: CallParticipantPayload[];
  selfId: string;
  hostId: string;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  peerStates: Record<string, RTCPeerConnectionState>;
  media: CallMedia | null;
  muted: boolean;
  cameraOn: boolean;
  joining: boolean;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onLeave: () => void;
}

function initialOf(name: string): string {
  const chars = Array.from(name.trim());
  return (chars[0] ?? "?").toUpperCase();
}

function StreamVideo({
  stream,
  muted,
  mirrored,
  visible,
}: {
  stream: MediaStream | null;
  muted: boolean;
  mirrored: boolean;
  visible: boolean;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      aria-hidden={!visible}
      className={cn(
        "h-full w-full object-cover",
        mirrored && "-scale-x-100",
        !visible && "sr-only",
      )}
    />
  );
}

/** In-call panel: local preview, remote tiles and call controls. */
export function CallPanel({
  participants,
  selfId,
  hostId,
  localStream,
  remoteStreams,
  peerStates,
  media,
  muted,
  cameraOn,
  joining,
  onToggleMute,
  onToggleCamera,
  onLeave,
}: CallPanelProps) {
  const { messages: m } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);

  useEffect(() => {
    setFullscreenAvailable(
      typeof document !== "undefined" &&
        document.fullscreenEnabled &&
        typeof containerRef.current?.requestFullscreen === "function",
    );
    const handleChange = (): void => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", handleChange);
    return () => document.removeEventListener("fullscreenchange", handleChange);
  }, []);

  const toggleFullscreen = (): void => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement === container) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (typeof container.requestFullscreen === "function") {
      void container.requestFullscreen().catch(() => undefined);
    }
  };

  const othersCount = participants.filter((participant) => participant.userId !== selfId).length;
  const canToggleCamera = media === "video";
  const gridClass =
    participants.length <= 1
      ? "grid-cols-1"
      : participants.length === 2
        ? "grid-cols-1 sm:grid-cols-2"
        : participants.length <= 4
          ? "grid-cols-1 xs:grid-cols-2 sm:grid-cols-2"
          : "grid-cols-1 xs:grid-cols-2 lg:grid-cols-3";

  const statusText = (state: RTCPeerConnectionState | undefined): string | null => {
    switch (state) {
      case "failed":
        return m.call.status.failed;
      case "disconnected":
        return m.call.status.reconnecting;
      case "connecting":
      case "new":
        return m.call.status.connecting;
      default:
        return null;
    }
  };

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={m.call.callRegionLabel}
      className="rounded-2xl border border-white/10 bg-slate-950/50 p-3"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          {joining ? (
            <>
              <Loader2 className="size-3.5 animate-spin text-cyan-300" aria-hidden="true" />
              <span>{m.call.joining}</span>
            </>
          ) : (
            <span>{formatMessage(m.call.participantsCount, { count: participants.length })}</span>
          )}
        </p>
        {fullscreenAvailable ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? m.call.exitFullscreen : m.call.fullscreen}
            aria-pressed={isFullscreen}
          >
            {isFullscreen ? (
              <Minimize2 aria-hidden="true" />
            ) : (
              <Maximize2 aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? m.call.exitFullscreen : m.call.fullscreen}
            </span>
          </Button>
        ) : null}
      </div>

      <div className={cn("grid gap-2.5", gridClass)}>
        {participants.map((participant) => {
          const isSelf = participant.userId === selfId;
          const isHost = participant.userId === hostId;
          const stream = isSelf ? localStream : (remoteStreams[participant.userId] ?? null);
          const hasVideo =
            participant.media === "video" && participant.cameraOn && stream !== null;
          const state = isSelf ? undefined : statusText(peerStates[participant.userId]);
          const tileLabel = isSelf
            ? m.call.selfTile
            : formatMessage(m.call.remoteTile, { name: participant.displayName });
          const micLabel = participant.muted ? m.call.micMuted : m.call.micOn;

          return (
            <div
              key={participant.userId}
              role="group"
              aria-label={tileLabel}
              className="relative aspect-video min-h-28 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-slate-900/90 to-slate-950/90"
            >
              {stream ? (
                <StreamVideo
                  stream={stream}
                  muted={isSelf}
                  mirrored={isSelf}
                  visible={hasVideo}
                />
              ) : null}

              {!hasVideo ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-12 items-center justify-center rounded-full text-base font-semibold ring-1 ring-white/10",
                      isHost
                        ? "bg-amber-500/20 text-amber-100"
                        : "bg-violet-500/20 text-violet-100",
                    )}
                  >
                    {initialOf(participant.displayName)}
                  </span>
                  {participant.media === "video" && !participant.cameraOn ? (
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <VideoOff className="size-3.5" aria-hidden="true" />
                      {m.call.cameraIsOff}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-slate-950/90 to-transparent px-2.5 pb-2 pt-6">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="truncate text-xs font-medium text-foreground/95">
                    {participant.displayName}
                  </span>
                  {isSelf ? (
                    <Badge variant="muted" className="px-1.5 py-0 text-[10px]">
                      {m.call.you}
                    </Badge>
                  ) : null}
                  {isHost ? <HostBadge className="px-1.5 py-0 text-[10px]" /> : null}
                </span>
                <span
                  className="flex shrink-0 items-center gap-1"
                  title={micLabel}
                  aria-label={micLabel}
                >
                  {participant.muted ? (
                    <MicOff className="size-3.5 text-red-300" aria-hidden="true" />
                  ) : (
                    <Mic className="size-3.5 text-emerald-300" aria-hidden="true" />
                  )}
                </span>
              </div>

              {state ? (
                <span
                  className={cn(
                    "absolute start-2 top-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    peerStates[participant.userId] === "failed"
                      ? "border-red-400/30 bg-red-500/20 text-red-100"
                      : "border-white/10 bg-slate-950/70 text-muted-foreground",
                  )}
                  role="status"
                >
                  {peerStates[participant.userId] === "failed" ? null : (
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  )}
                  {state}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? m.call.unmuteMic : m.call.muteMic}
          className={cn(
            muted && "border-red-400/40 bg-red-500/15 text-red-100 hover:bg-red-500/25",
          )}
        >
          {muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
          <span>{muted ? m.call.unmuteMic : m.call.muteMic}</span>
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onToggleCamera}
          disabled={!canToggleCamera}
          aria-pressed={canToggleCamera ? cameraOn : false}
          aria-label={cameraOn ? m.call.cameraOff : m.call.cameraOn}
          className={cn(
            canToggleCamera && cameraOn && "border-cyan-400/30 bg-cyan-500/10 text-cyan-100",
            canToggleCamera && !cameraOn && "border-red-400/40 bg-red-500/15 text-red-100 hover:bg-red-500/25",
          )}
        >
          {cameraOn ? <Video aria-hidden="true" /> : <VideoOff aria-hidden="true" />}
          <span>{cameraOn ? m.call.cameraOff : m.call.cameraOn}</span>
        </Button>

        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={onLeave}
          aria-label={m.call.leave}
        >
          <PhoneOff aria-hidden="true" />
          <span>{m.call.leave}</span>
        </Button>
      </div>

      <p className="mt-3 text-center text-[11px] text-muted-foreground/90">
        {othersCount === 0 && !joining ? m.call.waitingForOthers : m.call.turnHint}
      </p>
    </div>
  );
}
