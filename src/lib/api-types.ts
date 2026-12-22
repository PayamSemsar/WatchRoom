// Shared API types that are safe to import from both client and server code.

import type { RoomMetaPayload } from "./socket-types";

export type ApiErrorCode =
  | "invalid_input"
  | "invalid_json"
  | "csrf_rejected"
  | "rate_limited"
  | "room_not_found"
  | "room_closed"
  | "wrong_password"
  | "room_full"
  | "not_a_member"
  | "forbidden"
  | "unauthorized"
  | "database_unavailable"
  | "server_error";

export interface ApiFailure {
  ok: false;
  error: ApiErrorCode;
  fieldErrors?: Record<string, string[]>;
}

export interface PublicRoomDto {
  roomCode: string;
  title: string | null;
  hasPassword: boolean;
  isActive: boolean;
  status: "ACTIVE" | "CLOSED";
  hostName: string;
  memberCount: number;
  maxMembers: number;
  createdAt: string;
}

export interface SessionDto {
  userId: string;
  displayName: string;
}

export interface CreateRoomSuccess {
  ok: true;
  room: {
    roomCode: string;
    title: string | null;
    hasPassword: boolean;
    isActive: boolean;
    createdAt: string;
  };
  shareUrl: string;
  session: SessionDto;
}

export interface JoinRoomSuccess {
  ok: true;
  room: PublicRoomDto;
  role: "HOST" | "MEMBER";
  shareUrl: string;
  session: SessionDto;
}

/** The room needs host approval before this guest can enter. */
export interface JoinRoomPendingSuccess {
  ok: true;
  pending: true;
  room: PublicRoomDto;
  session: SessionDto;
}

export interface UpdateRoomSettingsSuccess {
  ok: true;
  room: RoomMetaPayload & { roomCode: string };
}

export interface CheckRoomSuccess {
  ok: true;
  room: PublicRoomDto;
}

export interface LeaveRoomSuccess {
  ok: true;
  left: true;
  hostChanged: { hostId: string; hostName: string } | null;
}

export interface CloseRoomSuccess {
  ok: true;
  closed: true;
}

export interface SessionSuccess {
  ok: true;
  user: {
    id: string;
    displayName: string;
    authProvider: "GUEST" | "GOOGLE" | "GITHUB";
  } | null;
}

export function isApiFailure(value: unknown): value is ApiFailure {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    value.ok === false &&
    "error" in value &&
    typeof value.error === "string"
  );
}
