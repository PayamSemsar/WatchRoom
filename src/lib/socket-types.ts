// Shared Socket.IO event contracts used by the browser and the standalone
// realtime server. Only plain types and zod schemas (no runtime deps on Next).

import { z } from "zod";
import { sanitizeChatText } from "./sanitize";
import { isSafeHttpUrl, LIMITS } from "./validation";

export const MAX_VIDEO_POSITION_SECONDS = 864000; // 10 days
export const MAX_CHAT_MESSAGE_LENGTH = LIMITS.chatMessageMax;
export const CHAT_HISTORY_PAGE_SIZE = 30;

export type VideoSyncAction = "initial" | "load" | "play" | "pause" | "seek" | "sync";

export interface VideoStatePayload {
  videoUrl: string | null;
  /** Position (seconds) at serverTime. */
  position: number;
  isPlaying: boolean;
  /** Server clock (ms since epoch) when position was measured. */
  serverTime: number;
  action: VideoSyncAction;
}

export interface RoomSettingsPayload {
  allowChat: boolean;
  allowMic: boolean;
  allowCamera: boolean;
  allowMemberControl: boolean;
  requireApproval: boolean;
  maxMembers: number;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettingsPayload = {
  allowChat: true,
  allowMic: true,
  allowCamera: true,
  allowMemberControl: false,
  requireApproval: false,
  maxMembers: 20,
};

export interface RoomMetaPayload {
  title: string | null;
  settings: RoomSettingsPayload;
}

/** Normalizes a RoomSettings database row (or null) into a safe payload. */
export function roomSettingsFromRecord(
  settings:
    | {
        allowChat: boolean;
        allowMic: boolean;
        allowCamera: boolean;
        allowMemberControl: boolean;
        requireApproval: boolean;
        maxMembers: number;
      }
    | null
    | undefined,
): RoomSettingsPayload {
  if (!settings) return { ...DEFAULT_ROOM_SETTINGS };
  return {
    allowChat: settings.allowChat,
    allowMic: settings.allowMic,
    allowCamera: settings.allowCamera,
    allowMemberControl: settings.allowMemberControl,
    requireApproval: settings.requireApproval,
    maxMembers: settings.maxMembers,
  };
}

export interface RoomStatePayload {
  roomCode: string;
  title: string | null;
  settings: RoomSettingsPayload;
  hostId: string;
  hostName: string;
  online: number;
  video: VideoStatePayload;
  call: CallStatePayload | null;
}

export interface HostChangedPayload {
  roomCode: string;
  hostId: string;
  hostName: string;
}

export interface RoomClosedPayload {
  roomCode: string;
}

export interface RoomPresencePayload {
  roomCode: string;
  online: number;
}

export type RoomErrorCode =
  | "invalid_input"
  | "invalid_room_code"
  | "unauthorized"
  | "forbidden"
  | "forbidden_origin"
  | "not_a_member"
  | "room_not_found"
  | "room_closed"
  | "video_not_loaded"
  | "chat_disabled"
  | "rate_limited"
  | "server_error";

export interface RoomErrorPayload {
  code: RoomErrorCode;
}

export interface ClockSyncAckPayload {
  t0: number;
  serverTime: number;
}

// ---- Chat & members ----

export interface ChatMessagePayload {
  id: string;
  userId: string;
  displayName: string;
  content: string;
  /** Server time, ms since epoch. */
  createdAt: number;
}

export type SystemEventKind =
  | "member_joined"
  | "member_left"
  | "host_changed"
  | "room_closed";

/** Ephemeral system notice. Rendered from translations, never stored as HTML. */
export interface ChatSystemPayload {
  id: string;
  kind: SystemEventKind;
  actorName: string | null;
  createdAt: number;
}

export interface ChatHistoryPayload {
  /** Oldest first. */
  messages: ChatMessagePayload[];
  hasMore: boolean;
  /** Message id to pass as `before` for the next older page. */
  nextCursor: string | null;
}

export interface ChatTypingPayload {
  userId: string;
  displayName: string;
  typing: boolean;
}

export interface MemberPayload {
  userId: string;
  displayName: string;
  role: "HOST" | "MEMBER";
  online: boolean;
  /** Waiting for the host to approve the join request. */
  pending: boolean;
  joinedAt: number;
}

export interface RoomMembersPayload {
  members: MemberPayload[];
  online: number;
}

export interface ChatErrorPayload {
  context: "history" | "send";
  code: RoomErrorCode;
}

// ---- Voice & video calls (WebRTC mesh signaling) ----

export type CallMedia = "audio" | "video";

export interface CallParticipantPayload {
  userId: string;
  displayName: string;
  media: CallMedia;
  muted: boolean;
  cameraOn: boolean;
  /** Server clock (ms) when the participant joined the call. */
  joinedAt: number;
}

export interface CallStatePayload {
  callId: string;
  participants: CallParticipantPayload[];
  maxParticipants: number;
}

export type CallEndReason = "empty" | "room_closed";

export interface CallEndedPayload {
  callId: string;
  reason: CallEndReason;
}

export interface CallParticipantJoinedPayload {
  callId: string;
  participant: CallParticipantPayload;
}

export interface CallParticipantLeftPayload {
  callId: string;
  userId: string;
}

export interface CallParticipantUpdatedPayload {
  callId: string;
  participant: CallParticipantPayload;
}

export interface IceCandidatePayload {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export interface WebRtcOfferPayload {
  callId: string;
  from: string;
  sdp: string;
}

export interface WebRtcAnswerPayload {
  callId: string;
  from: string;
  sdp: string;
}

export interface WebRtcIcePayload {
  callId: string;
  from: string;
  candidate: IceCandidatePayload;
}

export type CallErrorCode =
  | "invalid_input"
  | "rate_limited"
  | "room_closed"
  | "room_not_found"
  | "not_a_member"
  | "call_full"
  | "call_not_active"
  | "not_in_call"
  | "peer_not_found"
  | "mic_disabled"
  | "camera_disabled"
  | "forbidden"
  | "server_error";

export interface CallErrorPayload {
  context: "join" | "signal" | "update" | "leave";
  code: CallErrorCode;
}

export interface ClientToServerEvents {
  "clock:sync": (payload: { t0: number }) => void;
  "video:load": (payload: { url: string }) => void;
  "video:play": (payload: { position: number }) => void;
  "video:pause": (payload: { position: number }) => void;
  "video:seek": (payload: { position: number }) => void;
  "video:resync": () => void;
  "chat:send": (payload: { content: string }) => void;
  "chat:history": (payload: { before?: string | null }) => void;
  "chat:typing": (payload: { typing: boolean }) => void;
  "call:join": (payload: { media: CallMedia }) => void;
  "call:leave": () => void;
  "call:update": (payload: { muted: boolean; cameraOn: boolean }) => void;
  "webrtc:offer": (payload: { callId: string; to: string; sdp: string }) => void;
  "webrtc:answer": (payload: { callId: string; to: string; sdp: string }) => void;
  "webrtc:ice": (payload: { callId: string; to: string; candidate: IceCandidatePayload }) => void;
}

export interface ServerToClientEvents {
  "room:state": (payload: RoomStatePayload) => void;
  "room:settings": (payload: RoomMetaPayload) => void;
  "video:state": (payload: VideoStatePayload) => void;
  "host:changed": (payload: HostChangedPayload) => void;
  "room:closed": (payload: RoomClosedPayload) => void;
  "room:presence": (payload: RoomPresencePayload) => void;
  "room:error": (payload: RoomErrorPayload) => void;
  "clock:sync:ack": (payload: ClockSyncAckPayload) => void;
  "room:members": (payload: RoomMembersPayload) => void;
  "chat:message": (payload: ChatMessagePayload) => void;
  "chat:system": (payload: ChatSystemPayload) => void;
  "chat:history": (payload: ChatHistoryPayload) => void;
  "chat:typing": (payload: ChatTypingPayload) => void;
  "chat:error": (payload: ChatErrorPayload) => void;
  "call:state": (payload: CallStatePayload) => void;
  "call:ended": (payload: CallEndedPayload) => void;
  "call:participant-joined": (payload: CallParticipantJoinedPayload) => void;
  "call:participant-left": (payload: CallParticipantLeftPayload) => void;
  "call:participant-updated": (payload: CallParticipantUpdatedPayload) => void;
  "call:error": (payload: CallErrorPayload) => void;
  "webrtc:offer": (payload: WebRtcOfferPayload) => void;
  "webrtc:answer": (payload: WebRtcAnswerPayload) => void;
  "webrtc:ice": (payload: WebRtcIcePayload) => void;
}

export interface InterServerEvents {
  ping: () => void;
}

export interface SocketData {
  userId: string;
  roomCode: string;
  roomId: string;
}

// ---- Zod payload schemas (validated on the server for every event) ----

export const clockSyncPayloadSchema = z.object({
  t0: z.number().finite(),
});

export const videoLoadPayloadSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.videoUrlMax)
    .refine(isSafeHttpUrl),
});

export const videoPositionPayloadSchema = z.object({
  position: z.number().finite().min(0).max(MAX_VIDEO_POSITION_SECONDS),
});

/** Chat message: raw bound, sanitize, then enforce 1..1000 characters. */
export const chatSendPayloadSchema = z.object({
  content: z
    .string()
    .max(MAX_CHAT_MESSAGE_LENGTH * 4)
    .transform((value) => sanitizeChatText(value, MAX_CHAT_MESSAGE_LENGTH * 4))
    .pipe(z.string().min(1).max(MAX_CHAT_MESSAGE_LENGTH)),
});

export const chatHistoryPayloadSchema = z
  .object({
    before: z.string().trim().min(1).max(64).nullable().optional(),
  })
  .optional();

export const chatTypingPayloadSchema = z.object({
  typing: z.boolean(),
});

// ---- Call signaling schemas ----

export const MAX_SDP_LENGTH = 20_000;
export const MAX_ICE_CANDIDATE_LENGTH = 2_048;
export const CALL_ID_MAX_LENGTH = 64;
export const USER_ID_MAX_LENGTH = 64;

export const callJoinPayloadSchema = z.object({
  media: z.enum(["audio", "video"]),
});

export const callUpdatePayloadSchema = z.object({
  muted: z.boolean(),
  cameraOn: z.boolean(),
});

const sdpSchema = z
  .string()
  .min(1)
  .max(MAX_SDP_LENGTH)
  .refine((value) => value.startsWith("v=0"), "Invalid SDP");

const callIdSchema = z.string().min(1).max(CALL_ID_MAX_LENGTH);
const userIdSchema = z.string().min(1).max(USER_ID_MAX_LENGTH);

export const webrtcOfferPayloadSchema = z.object({
  callId: callIdSchema,
  to: userIdSchema,
  sdp: sdpSchema,
});

export const webrtcAnswerPayloadSchema = z.object({
  callId: callIdSchema,
  to: userIdSchema,
  sdp: sdpSchema,
});

export const iceCandidateSchema = z.object({
  candidate: z.string().max(MAX_ICE_CANDIDATE_LENGTH),
  sdpMid: z.string().max(64).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
});

export const webrtcIcePayloadSchema = z.object({
  callId: callIdSchema,
  to: userIdSchema,
  candidate: iceCandidateSchema,
});

/** Position the video should be at, given the local estimate of server time. */
export function computeTargetPosition(
  state: Pick<VideoStatePayload, "position" | "isPlaying" | "serverTime">,
  serverNow: number,
): number {
  const elapsed = state.isPlaying ? (serverNow - state.serverTime) / 1000 : 0;
  return Math.max(0, state.position + elapsed);
}
