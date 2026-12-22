"use client";

import { Loader2, Phone, TriangleAlert, Video, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { CallPanel } from "@/components/room/call-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRoomCall, type CallLocalError } from "@/hooks/use-room-call";
import type { RoomRealtime } from "@/hooks/use-room-realtime";
import { formatMessage, type Messages } from "@/lib/i18n";
import type {
  CallErrorCode,
  CallParticipantPayload,
} from "@/lib/socket-types";

interface RoomCallProps {
  rt: RoomRealtime;
  currentUserId: string;
  currentDisplayName: string;
  hostId: string;
  allowMic: boolean;
  allowCamera: boolean;
}

function localErrorText(key: CallLocalError, m: Messages): string {
  switch (key) {
    case "insecure":
      return m.call.errors.insecure;
    case "unsupported":
      return m.call.errors.unsupported;
    case "denied":
      return m.call.errors.denied;
    case "notFound":
      return m.call.errors.notFound;
    case "busy":
      return m.call.errors.busy;
    case "offline":
      return m.call.errors.offline;
    case "joinFailed":
      return m.call.errors.joinFailed;
    case "connectionLost":
      return m.call.errors.connectionLost;
    default:
      return m.call.errors.failed;
  }
}

function serverErrorText(code: CallErrorCode, m: Messages): string {
  switch (code) {
    case "call_full":
      return m.call.errors.callFull;
    case "rate_limited":
      return m.call.errors.rateLimited;
    case "invalid_input":
      return m.call.errors.invalidInput;
    case "room_closed":
      return m.call.errors.roomClosed;
    case "not_a_member":
      return m.call.errors.notMember;
    case "call_not_active":
      return m.call.errors.notActive;
    case "not_in_call":
      return m.call.errors.notInCall;
    case "peer_not_found":
      return m.call.errors.peerNotFound;
    case "mic_disabled":
      return m.call.errors.micDisabled;
    case "camera_disabled":
      return m.call.errors.cameraDisabled;
    case "forbidden":
      return m.call.errors.forbidden;
    default:
      return m.call.errors.failed;
  }
}

/** Call section in the room: start/join buttons, error alert and the call panel. */
export function RoomCall({
  rt,
  currentUserId,
  currentDisplayName,
  hostId,
  allowMic,
  allowCamera,
}: RoomCallProps) {
  const { messages: m } = useI18n();
  const call = useRoomCall(rt, currentUserId);
  const connected = rt.status === "connected";
  const activeCall = call.call;
  const activeCount = activeCall?.participants.length ?? 0;
  const isFull =
    activeCall !== null && activeCount >= activeCall.maxParticipants && !call.inCall;

  const errorText = call.localError
    ? localErrorText(call.localError, m)
    : rt.callError
      ? serverErrorText(rt.callError.code, m)
      : null;

  const showPanel = call.inCall || call.joining;

  let panelParticipants: CallParticipantPayload[] = [];
  if (activeCall && call.inCall) {
    panelParticipants = activeCall.participants;
  } else if (call.joining && call.media) {
    panelParticipants = [
      {
        userId: currentUserId,
        displayName: currentDisplayName,
        media: call.media,
        muted: false,
        cameraOn: call.media === "video" && allowCamera,
        joinedAt: Date.now(),
      },
    ];
  }

  const startAudio = (): void => call.startCall("audio");
  const startVideo = (): void => call.startCall("video");

  return (
    <Card className="animate-fade-up">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Phone className="size-4 text-cyan-300" aria-hidden="true" />
          {m.call.title}
          {activeCall ? (
            <span className="text-xs font-normal text-muted-foreground">
              ({formatMessage(m.call.activeSummary, { count: activeCount })})
            </span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {errorText ? (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-100"
          >
            <span className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{errorText}</span>
            </span>
            <button
              type="button"
              onClick={call.dismissError}
              aria-label={m.call.errors.dismiss}
              className="shrink-0 rounded-lg p-1 text-red-100/80 transition-colors hover:bg-white/10 hover:text-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {showPanel ? (
          <>
            <CallPanel
              participants={panelParticipants}
              selfId={currentUserId}
              hostId={hostId}
              localStream={call.localStream}
              remoteStreams={call.remoteStreams}
              peerStates={call.peerStates}
              media={call.media}
              muted={call.muted}
              cameraOn={call.cameraOn}
              joining={call.joining}
              onToggleMute={call.toggleMute}
              onToggleCamera={call.toggleCamera}
              onLeave={call.leaveCall}
            />
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {activeCall ? m.call.activeHint : m.call.idleHint}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                onClick={startAudio}
                disabled={!connected || isFull || !allowMic}
                aria-label={activeCall ? m.call.joinAudio : m.call.startAudio}
                className="flex-1"
              >
                <Phone aria-hidden="true" />
                {activeCall ? m.call.joinAudio : m.call.startAudio}
              </Button>
              <Button
                type="button"
                onClick={startVideo}
                disabled={!connected || isFull || !allowMic || !allowCamera}
                aria-label={activeCall ? m.call.joinVideo : m.call.startVideo}
                className="flex-1"
              >
                <Video aria-hidden="true" />
                {activeCall ? m.call.joinVideo : m.call.startVideo}
              </Button>
            </div>
            {isFull ? (
              <p className="text-xs text-amber-300">{m.call.errors.callFull}</p>
            ) : null}
            {!allowMic ? (
              <p className="text-xs text-amber-300">{m.call.errors.micDisabled}</p>
            ) : !allowCamera ? (
              <p className="text-xs text-amber-300">{m.call.errors.cameraDisabled}</p>
            ) : null}
            {!connected ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5" aria-hidden="true" />
                {m.call.errors.offline}
              </p>
            ) : null}
          </div>
        )}

        {showPanel ? null : (
          <p className="text-xs leading-relaxed text-muted-foreground/90">{m.call.turnHint}</p>
        )}
      </CardContent>
    </Card>
  );
}

