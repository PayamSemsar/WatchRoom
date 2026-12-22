// Standalone Socket.IO server for WatchRoom realtime features.
// Run with: npm run socket
//
// Part 2: authenticated room channels, authoritative video playback sync
// (host-only actions), clock sync, host transfer and room-closed notices.
// Part 3: realtime text chat (stored in Message), paginated history, system
// notices, member list with live presence and typing indicators.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Prisma } from "@prisma/client";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { getPrisma } from "../src/lib/prisma";
import { clearRateLimitPrefix, rateLimit } from "../src/lib/rate-limit";
import { normalizeRoomCode } from "../src/lib/room-code";
import { hashSessionToken, SESSION_COOKIE } from "../src/lib/token";
import {
  CHAT_HISTORY_PAGE_SIZE,
  callJoinPayloadSchema,
  callUpdatePayloadSchema,
  chatHistoryPayloadSchema,
  chatSendPayloadSchema,
  chatTypingPayloadSchema,
  clockSyncPayloadSchema,
  videoLoadPayloadSchema,
  videoPositionPayloadSchema,
  webrtcAnswerPayloadSchema,
  webrtcIcePayloadSchema,
  webrtcOfferPayloadSchema,
  type CallErrorCode,
  type CallMedia,
  type CallParticipantPayload,
  type CallStatePayload,
  type ChatHistoryPayload,
  type ChatMessagePayload,
  type ChatSystemPayload,
  type ClientToServerEvents,
  roomSettingsFromRecord,
  type IceCandidatePayload,
  type InterServerEvents,
  type MemberPayload,
  type RoomErrorCode,
  type RoomMembersPayload,
  type RoomSettingsPayload,
  type ServerToClientEvents,
  type SocketData,
  type SystemEventKind,
  type VideoStatePayload,
} from "../src/lib/socket-types";

interface ServerSocketData extends SocketData {
  displayName: string;
  initialTitle?: string | null;
  initialSettings?: RoomSettingsPayload;
  initialHostId?: string;
  initialHostName?: string;
  initialVideo?: VideoStatePayload;
}

type WatchRoomSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  ServerSocketData
>;

type WatchRoomServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  ServerSocketData
>;

// ---- Configuration ----

function resolvePort(): number {
  const fromEnv = Number(process.env.SOCKET_PORT);
  if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  try {
    const url = new URL(process.env.SOCKET_URL ?? "http://localhost:3001");
    const port = Number(url.port);
    if (Number.isInteger(port) && port > 0) return port;
  } catch {
    // Fall back to the default port below.
  }
  return 3001;
}

function resolveAllowedOrigins(): string[] {
  const raw = [
    process.env.SOCKET_CORS_ORIGIN ?? "",
    process.env.NEXT_PUBLIC_APP_URL ?? "",
    "http://localhost:3000",
    "https://localhost:3000",
    "http://127.0.0.1:3000",
  ].join(",");
  const origins = raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
  return [...new Set(origins)];
}

/** Max participants in one mesh call. Configurable with MAX_CALL_PARTICIPANTS (2..8). */
function resolveMaxCallParticipants(): number {
  const raw = Number(process.env.MAX_CALL_PARTICIPANTS);
  if (!Number.isInteger(raw)) return 4;
  return Math.min(8, Math.max(2, raw));
}

const MAX_CALL_PARTICIPANTS = resolveMaxCallParticipants();

const ALLOWED_ORIGINS = resolveAllowedOrigins();

/** Browser Origin check. Missing or unknown origins are rejected. */
function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return false;
  return ALLOWED_ORIGINS.includes(origin.replace(/\/+$/, ""));
}

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (key === name) return part.slice(index + 1).trim();
  }
  return null;
}

const handshakeAuthSchema = z.object({
  roomCode: z.string().trim().min(1).max(32),
});

// ---- Helpers ----

const channelFor = (roomCode: string): string => `room:${roomCode}`;
/** Private channel for one user in one room; signaling is delivered only here. */
const userChannelFor = (roomCode: string, userId: string): string =>
  `room:${roomCode}:user:${userId}`;

function emptyVideo(): VideoStatePayload {
  return {
    videoUrl: null,
    position: 0,
    isPlaying: false,
    serverTime: Date.now(),
    action: "initial",
  };
}

function systemNotice(
  kind: SystemEventKind,
  actorName: string | null = null,
): ChatSystemPayload {
  return {
    id: randomUUID(),
    kind,
    actorName,
    createdAt: Date.now(),
  };
}

function emitError(socket: WatchRoomSocket, code: RoomErrorCode): void {
  socket.emit("room:error", { code });
}

/** Per-socket sliding-window rate limit. */
function allowEvent(
  socket: WatchRoomSocket,
  bucket: string,
  limit: number,
  windowMs: number,
): boolean {
  return rateLimit(`socket:${socket.id}:${bucket}`, limit, windowMs).success;
}

/** Per-user sliding-window rate limit (shared across that user's sockets). */
function allowUserEvent(
  socket: WatchRoomSocket,
  bucket: string,
  limit: number,
  windowMs: number,
): boolean {
  return rateLimit(`user:${socket.data.userId}:${bucket}`, limit, windowMs).success;
}

// ---- Live presence (which users have at least one socket in a room) ----

const userSockets = new Map<string, Map<string, Set<string>>>();

/** Adds a socket for a user. Returns true when the user just came online. */
function addPresence(roomCode: string, userId: string, socketId: string): boolean {
  let roomUsers = userSockets.get(roomCode);
  if (!roomUsers) {
    roomUsers = new Map();
    userSockets.set(roomCode, roomUsers);
  }
  let sockets = roomUsers.get(userId);
  const wasOffline = !sockets || sockets.size === 0;
  if (!sockets) {
    sockets = new Set();
    roomUsers.set(userId, sockets);
  }
  sockets.add(socketId);
  return wasOffline;
}

/** Removes a socket for a user. Returns true when the user has no sockets left. */
function removePresence(roomCode: string, userId: string, socketId: string): boolean {
  const roomUsers = userSockets.get(roomCode);
  if (!roomUsers) return true;
  const sockets = roomUsers.get(userId);
  if (!sockets) return true;
  sockets.delete(socketId);
  if (sockets.size === 0) {
    roomUsers.delete(userId);
    if (roomUsers.size === 0) userSockets.delete(roomCode);
    return true;
  }
  return false;
}

function isUserOnline(roomCode: string, userId: string): boolean {
  return (userSockets.get(roomCode)?.get(userId)?.size ?? 0) > 0;
}

function onlineUserCount(roomCode: string): number {
  return userSockets.get(roomCode)?.size ?? 0;
}

// ---- Authorization helpers (always re-read from the database) ----

type HostCheck = { ok: true } | { ok: false; code: RoomErrorCode };

/**
 * Checks who may control synced playback. Loading a new video URL is always
 * host-only; play/pause/seek are allowed for ONLINE members only when the
 * host enabled `allowMemberControl`. Reads database state on every action.
 */
async function verifyVideoControl(
  socket: WatchRoomSocket,
  action: "load" | "control",
): Promise<HostCheck> {
  try {
    const prisma = getPrisma();
    const room = await prisma.room.findUnique({
      where: { id: socket.data.roomId },
      select: {
        hostId: true,
        isActive: true,
        status: true,
        settings: { select: { allowMemberControl: true } },
      },
    });
    if (!room) return { ok: false, code: "room_not_found" };
    if (!room.isActive || room.status !== "ACTIVE") {
      return { ok: false, code: "room_closed" };
    }
    if (room.hostId === socket.data.userId) return { ok: true };
    if (action === "load") return { ok: false, code: "forbidden" };
    if (!room.settings?.allowMemberControl) return { ok: false, code: "forbidden" };
    const member = await prisma.roomMember.findUnique({
      where: {
        roomId_userId: { roomId: socket.data.roomId, userId: socket.data.userId },
      },
      select: { status: true },
    });
    if (!member || member.status !== "ONLINE") {
      return { ok: false, code: "not_a_member" };
    }
    return { ok: true };
  } catch (error) {
    console.error("[socket] video control check failed", error);
    return { ok: false, code: "server_error" };
  }
}

type MemberCheck =
  | { ok: true; displayName: string; settings: RoomSettingsPayload }
  | { ok: false; code: RoomErrorCode };

/** Verifies the room is open and the connected user is still an ONLINE member. */
async function verifyMember(socket: WatchRoomSocket): Promise<MemberCheck> {
  try {
    const prisma = getPrisma();
    const [room, member] = await Promise.all([
      prisma.room.findUnique({
        where: { id: socket.data.roomId },
        select: {
          isActive: true,
          status: true,
          settings: {
            select: {
              allowChat: true,
              allowMic: true,
              allowCamera: true,
              allowMemberControl: true,
              requireApproval: true,
              maxMembers: true,
            },
          },
        },
      }),
      prisma.roomMember.findUnique({
        where: {
          roomId_userId: { roomId: socket.data.roomId, userId: socket.data.userId },
        },
        select: { status: true, user: { select: { displayName: true } } },
      }),
    ]);
    if (!room) return { ok: false, code: "room_not_found" };
    if (!room.isActive || room.status !== "ACTIVE") {
      return { ok: false, code: "room_closed" };
    }
    if (!member || member.status !== "ONLINE") {
      return { ok: false, code: "not_a_member" };
    }
    return {
      ok: true,
      displayName: member.user.displayName,
      settings: roomSettingsFromRecord(room.settings),
    };
  } catch (error) {
    console.error("[socket] member check failed", error);
    return { ok: false, code: "server_error" };
  }
}

/** True only while the user is still an ONLINE member of the room. */
async function isOnlineRoomMember(roomId: string, userId: string): Promise<boolean> {
  try {
    const member = await getPrisma().roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { status: true },
    });
    return member?.status === "ONLINE";
  } catch (error) {
    console.error("[socket] target membership check failed", error);
    return false;
  }
}

// ---- Chat & member helpers ----

/**
 * Sends one page of chat history to a single socket.
 * `before` is the id of the oldest message the client already has.
 */
async function sendChatHistory(
  socket: WatchRoomSocket,
  roomId: string,
  before: string | null,
): Promise<void> {
  try {
    const prisma = getPrisma();
    const conditions: Prisma.MessageWhereInput[] = [];

    if (before) {
      const cursor = await prisma.message.findUnique({
        where: { id: before },
        select: { id: true, roomId: true, createdAt: true },
      });
      if (!cursor || cursor.roomId !== roomId) {
        socket.emit("chat:error", { context: "history", code: "invalid_input" });
        return;
      }
      conditions.push({
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      });
    }

    const rows = await prisma.message.findMany({
      where: { roomId, ...(conditions.length > 0 ? { AND: conditions } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: CHAT_HISTORY_PAGE_SIZE + 1,
      select: {
        id: true,
        userId: true,
        content: true,
        createdAt: true,
        user: { select: { displayName: true } },
      },
    });

    const hasMore = rows.length > CHAT_HISTORY_PAGE_SIZE;
    const page = hasMore ? rows.slice(0, CHAT_HISTORY_PAGE_SIZE) : rows;
    const messages: ChatMessagePayload[] = page.reverse().map((row) => ({
      id: row.id,
      userId: row.userId,
      displayName: row.user.displayName,
      content: row.content,
      createdAt: row.createdAt.getTime(),
    }));

    const oldest = messages[0];
    const payload: ChatHistoryPayload = {
      messages,
      hasMore,
      nextCursor: hasMore && oldest ? oldest.id : null,
    };
    socket.emit("chat:history", payload);
  } catch (error) {
    console.error("[socket] chat history failed", error);
    socket.emit("chat:error", { context: "history", code: "server_error" });
  }
}

/** Builds the member list with live online status from both DB and sockets. */
async function buildMembersPayload(
  roomCode: string,
  roomId: string,
): Promise<RoomMembersPayload | null> {
  const room = await getPrisma().room.findUnique({
    where: { id: roomId },
    select: {
      hostId: true,
      members: {
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
        select: {
          userId: true,
          status: true,
          joinedAt: true,
          user: { select: { displayName: true } },
        },
      },
    },
  });
  if (!room) return null;

  const members: MemberPayload[] = room.members.map((member) => ({
    userId: member.userId,
    displayName: member.user.displayName,
    role: member.userId === room.hostId ? "HOST" : "MEMBER",
    online: member.status === "ONLINE" && isUserOnline(roomCode, member.userId),
    pending: member.status === "PENDING",
    joinedAt: member.joinedAt.getTime(),
  }));

  const rank = (member: MemberPayload): number =>
    member.role === "HOST" ? 0 : member.online ? 1 : member.pending ? 2 : 3;
  members.sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.joinedAt - b.joinedAt;
  });

  return {
    members,
    online: members.filter((member) => member.online).length,
  };
}

async function broadcastMembers(roomCode: string, roomId: string): Promise<void> {
  try {
    const payload = await buildMembersPayload(roomCode, roomId);
    if (!payload) return;
    io.to(channelFor(roomCode)).emit("room:members", payload);
  } catch (error) {
    console.error("[socket] member broadcast failed", error);
  }
}

// ---- Call state (in-memory, single socket process) ----

interface CallSession {
  id: string;
  participants: Map<string, CallParticipantPayload>;
}

const calls = new Map<string, CallSession>();

function toCallState(call: CallSession): CallStatePayload {
  const participants = [...call.participants.values()].sort(
    (a, b) => a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId),
  );
  return {
    callId: call.id,
    participants,
    maxParticipants: MAX_CALL_PARTICIPANTS,
  };
}

function broadcastCallState(roomCode: string, call: CallSession): void {
  io.to(channelFor(roomCode)).emit("call:state", toCallState(call));
}

function endCallForRoom(roomCode: string, reason: "empty" | "room_closed"): void {
  const call = calls.get(roomCode);
  if (!call) return;
  calls.delete(roomCode);
  io.to(channelFor(roomCode)).emit("call:ended", { callId: call.id, reason });
}

function removeParticipantFromCall(roomCode: string, userId: string): void {
  const call = calls.get(roomCode);
  if (!call) return;
  if (!call.participants.delete(userId)) return;
  if (call.participants.size === 0) {
    calls.delete(roomCode);
    io.to(channelFor(roomCode)).emit("call:ended", { callId: call.id, reason: "empty" });
    return;
  }
  broadcastCallState(roomCode, call);
}

function toCallErrorCode(code: RoomErrorCode): CallErrorCode {
  switch (code) {
    case "invalid_input":
    case "rate_limited":
    case "room_closed":
    case "room_not_found":
    case "not_a_member":
    case "forbidden":
    case "server_error":
      return code;
    default:
      return "server_error";
  }
}

// ---- Video helpers ----

type VideoMutation =
  | { action: "load"; url: string }
  | { action: "play" | "pause"; position: number }
  | { action: "seek"; position: number };

type VideoMutationResult =
  | { ok: true; state: VideoStatePayload }
  | { ok: false; code: RoomErrorCode };

/** Writes the authoritative playback state and stamps it with server time. */
async function applyVideoMutation(
  roomId: string,
  mutation: VideoMutation,
): Promise<VideoMutationResult> {
  const prisma = getPrisma();
  const now = new Date();
  try {
    if (mutation.action !== "load") {
      const current = await prisma.videoSession.findUnique({
        where: { roomId },
        select: { videoUrl: true },
      });
      if (!current || !current.videoUrl) return { ok: false, code: "video_not_loaded" };
    }

    const select = { videoUrl: true, position: true, isPlaying: true } as const;
    let session: { videoUrl: string | null; position: number; isPlaying: boolean };

    if (mutation.action === "load") {
      const data = {
        videoUrl: mutation.url,
        position: 0,
        isPlaying: false,
        lastSyncedAt: now,
      };
      session = await prisma.videoSession.upsert({
        where: { roomId },
        create: { roomId, ...data },
        update: data,
        select,
      });
    } else if (mutation.action === "play" || mutation.action === "pause") {
      const isPlaying = mutation.action === "play";
      const data = { position: mutation.position, isPlaying, lastSyncedAt: now };
      session = await prisma.videoSession.upsert({
        where: { roomId },
        create: { roomId, videoUrl: null, ...data },
        update: data,
        select,
      });
    } else {
      const data = { position: mutation.position, lastSyncedAt: now };
      session = await prisma.videoSession.upsert({
        where: { roomId },
        create: { roomId, videoUrl: null, isPlaying: false, ...data },
        update: data,
        select,
      });
    }

    return {
      ok: true,
      state: {
        videoUrl: session.videoUrl,
        position: session.position,
        isPlaying: session.isPlaying,
        serverTime: now.getTime(),
        action: mutation.action,
      },
    };
  } catch (error) {
    console.error("[socket] video update failed", error);
    return { ok: false, code: "server_error" };
  }
}

// ---- Server ----

const port = resolvePort();
const httpServer = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ ok: true, service: "watchroom-socket" }));
});

const io: WatchRoomServer = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  ServerSocketData
>(httpServer, {
  cors: {
    origin: ALLOWED_ORIGINS,
    credentials: true,
  },
  // Modest limits: control events, chat messages and SDP offers/answers.
  maxHttpBufferSize: 64 * 1024,
});

// Handshake: Origin + session cookie + room membership are all verified here.
io.use(async (socket, next) => {
  const origin = socket.handshake.headers.origin;
  if (!isOriginAllowed(origin)) {
    next(new Error("forbidden_origin"));
    return;
  }

  const parsedAuth = handshakeAuthSchema.safeParse(socket.handshake.auth);
  const roomCode = parsedAuth.success ? normalizeRoomCode(parsedAuth.data.roomCode) : null;
  if (!roomCode) {
    next(new Error("invalid_room_code"));
    return;
  }

  const token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
  if (!token || token.length < 32) {
    next(new Error("unauthorized"));
    return;
  }

  try {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { sessionHash: hashSessionToken(token) },
      select: { id: true, displayName: true },
    });
    if (!user) {
      next(new Error("unauthorized"));
      return;
    }

    const room = await prisma.room.findUnique({
      where: { roomCode },
      select: {
        id: true,
        title: true,
        hostId: true,
        isActive: true,
        status: true,
        host: { select: { displayName: true } },
        settings: {
          select: {
            allowChat: true,
            allowMic: true,
            allowCamera: true,
            allowMemberControl: true,
            requireApproval: true,
            maxMembers: true,
          },
        },
        videoSession: {
          select: { videoUrl: true, position: true, isPlaying: true, lastSyncedAt: true },
        },
      },
    });
    if (!room) {
      next(new Error("room_not_found"));
      return;
    }
    if (!room.isActive || room.status !== "ACTIVE") {
      next(new Error("room_closed"));
      return;
    }

    const member = await prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId: room.id, userId: user.id } },
      select: { status: true },
    });
    if (!member || member.status !== "ONLINE") {
      next(new Error("not_a_member"));
      return;
    }

    socket.data.userId = user.id;
    socket.data.displayName = user.displayName;
    socket.data.roomCode = roomCode;
    socket.data.roomId = room.id;
    socket.data.initialTitle = room.title;
    socket.data.initialSettings = roomSettingsFromRecord(room.settings);
    socket.data.initialHostId = room.hostId;
    socket.data.initialHostName = room.host.displayName;
    socket.data.initialVideo = room.videoSession
      ? {
          videoUrl: room.videoSession.videoUrl,
          position: room.videoSession.position,
          isPlaying: room.videoSession.isPlaying,
          serverTime: room.videoSession.lastSyncedAt.getTime(),
          action: "initial",
        }
      : emptyVideo();
    next();
  } catch (error) {
    console.error("[socket] handshake failed", error);
    next(new Error("server_error"));
  }
});

io.on("connection", (socket) => {
  const { roomCode, roomId } = socket.data;
  const channel = channelFor(roomCode);

  void (async () => {
    try {
      await socket.join(channel);
      await socket.join(userChannelFor(roomCode, socket.data.userId));
      const becameOnline = addPresence(roomCode, socket.data.userId, socket.id);

      snapshots.set(roomCode, {
        hostId: socket.data.initialHostId ?? "",
        hostName: socket.data.initialHostName ?? "",
        active: true,
        metaFingerprint: JSON.stringify({
          title: socket.data.initialTitle ?? null,
          settings: socket.data.initialSettings ?? roomSettingsFromRecord(null),
        }),
        membersFingerprint: "",
      });

      // New members (and reconnects) get the current state right away.
      socket.emit("room:state", {
        roomCode,
        title: socket.data.initialTitle ?? null,
        settings: socket.data.initialSettings ?? roomSettingsFromRecord(null),
        hostId: socket.data.initialHostId ?? "",
        hostName: socket.data.initialHostName ?? "",
        online: onlineUserCount(roomCode),
        video: socket.data.initialVideo ?? emptyVideo(),
        call: calls.has(roomCode) ? toCallState(calls.get(roomCode) as CallSession) : null,
      });

      // Latest page of chat history for the room.
      await sendChatHistory(socket, roomId, null);

      // Member list with live presence.
      await broadcastMembers(roomCode, roomId);

      if (becameOnline) {
        socket
          .to(channel)
          .emit("chat:system", systemNotice("member_joined", socket.data.displayName));
      }
    } catch (error) {
      console.error("[socket] join failed", error);
      socket.disconnect(true);
    }
  })();

  socket.on("clock:sync", (payload) => {
    if (!allowEvent(socket, "clock", 40, 10_000)) return;
    const parsed = clockSyncPayloadSchema.safeParse(payload);
    if (!parsed.success) return;
    socket.emit("clock:sync:ack", { t0: parsed.data.t0, serverTime: Date.now() });
  });

  socket.on("video:resync", () => {
    if (!allowEvent(socket, "resync", 15, 10_000)) {
      emitError(socket, "rate_limited");
      return;
    }
    void (async () => {
      try {
        const session = await getPrisma().videoSession.findUnique({
          where: { roomId },
          select: { videoUrl: true, position: true, isPlaying: true, lastSyncedAt: true },
        });
        socket.emit("video:state", {
          videoUrl: session?.videoUrl ?? null,
          position: session?.position ?? 0,
          isPlaying: session?.isPlaying ?? false,
          serverTime: session ? session.lastSyncedAt.getTime() : Date.now(),
          action: "sync",
        });
      } catch (error) {
        console.error("[socket] resync failed", error);
        emitError(socket, "server_error");
      }
    })();
  });

  const runVideoAction = (action: "load" | "control", mutation: VideoMutation): void => {
    void (async () => {
      if (!allowEvent(socket, "video", 30, 5_000)) {
        emitError(socket, "rate_limited");
        return;
      }
      const control = await verifyVideoControl(socket, action);
      if (!control.ok) {
        emitError(socket, control.code);
        return;
      }
      const result = await applyVideoMutation(roomId, mutation);
      if (!result.ok) {
        emitError(socket, result.code);
        return;
      }
      io.to(channel).emit("video:state", result.state);
    })();
  };

  socket.on("video:load", (payload) => {
    const parsed = videoLoadPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      emitError(socket, "invalid_input");
      return;
    }
    runVideoAction("load", { action: "load", url: parsed.data.url });
  });

  socket.on("video:play", (payload) => {
    const parsed = videoPositionPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      emitError(socket, "invalid_input");
      return;
    }
    runVideoAction("control", { action: "play", position: parsed.data.position });
  });

  socket.on("video:pause", (payload) => {
    const parsed = videoPositionPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      emitError(socket, "invalid_input");
      return;
    }
    runVideoAction("control", { action: "pause", position: parsed.data.position });
  });

  socket.on("video:seek", (payload) => {
    const parsed = videoPositionPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      emitError(socket, "invalid_input");
      return;
    }
    runVideoAction("control", { action: "seek", position: parsed.data.position });
  });

  // ---- Chat ----

  socket.on("chat:send", (payload) => {
    void (async () => {
      // Two windows: short burst and per-minute cap. Keyed by user id.
      if (
        !allowUserEvent(socket, "chat:burst", 5, 5_000) ||
        !allowUserEvent(socket, "chat:minute", 20, 60_000)
      ) {
        socket.emit("chat:error", { context: "send", code: "rate_limited" });
        return;
      }

      const parsed = chatSendPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        socket.emit("chat:error", { context: "send", code: "invalid_input" });
        return;
      }

      const access = await verifyMember(socket);
      if (!access.ok) {
        socket.emit("chat:error", { context: "send", code: access.code });
        return;
      }
      if (!access.settings.allowChat) {
        socket.emit("chat:error", { context: "send", code: "chat_disabled" });
        return;
      }

      try {
        const created = await getPrisma().message.create({
          data: {
            roomId,
            userId: socket.data.userId,
            content: parsed.data.content,
          },
          select: { id: true, userId: true, content: true, createdAt: true },
        });
        const message: ChatMessagePayload = {
          id: created.id,
          userId: created.userId,
          displayName: access.displayName,
          content: created.content,
          createdAt: created.createdAt.getTime(),
        };
        io.to(channel).emit("chat:message", message);
      } catch (error) {
        console.error("[socket] chat send failed", error);
        socket.emit("chat:error", { context: "send", code: "server_error" });
      }
    })();
  });

  socket.on("chat:history", (payload) => {
    void (async () => {
      if (!allowUserEvent(socket, "chat:history", 30, 10_000)) {
        socket.emit("chat:error", { context: "history", code: "rate_limited" });
        return;
      }
      const parsed = chatHistoryPayloadSchema.safeParse(payload ?? {});
      if (!parsed.success) {
        socket.emit("chat:error", { context: "history", code: "invalid_input" });
        return;
      }
      const access = await verifyMember(socket);
      if (!access.ok) {
        socket.emit("chat:error", { context: "history", code: access.code });
        return;
      }
      await sendChatHistory(socket, roomId, parsed.data?.before ?? null);
    })();
  });

  socket.on("chat:typing", (payload) => {
    const parsed = chatTypingPayloadSchema.safeParse(payload);
    if (!parsed.success) return;
    if (!allowUserEvent(socket, "chat:typing", 15, 5_000)) return;
    void (async () => {
      const access = await verifyMember(socket);
      if (!access.ok || !access.settings.allowChat) return;
      socket.to(channel).emit("chat:typing", {
        userId: socket.data.userId,
        displayName: access.displayName,
        typing: parsed.data.typing,
      });
    })();
  });

  // ---- Voice & video call signaling ----

  const emitCallError = (
    context: "join" | "signal" | "update" | "leave",
    code: CallErrorCode,
  ): void => {
    socket.emit("call:error", { context, code });
  };

  socket.on("call:join", (payload) => {
    void (async () => {
      if (!allowUserEvent(socket, "call:join", 15, 30_000)) {
        emitCallError("join", "rate_limited");
        return;
      }
      const parsed = callJoinPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        emitCallError("join", "invalid_input");
        return;
      }
      const access = await verifyMember(socket);
      if (!access.ok) {
        emitCallError("join", toCallErrorCode(access.code));
        return;
      }
      if (!access.settings.allowMic) {
        emitCallError("join", "mic_disabled");
        return;
      }
      if (parsed.data.media === "video" && !access.settings.allowCamera) {
        emitCallError("join", "camera_disabled");
        return;
      }

      const existing = calls.get(roomCode);
      if (existing && existing.participants.has(socket.data.userId)) {
        // Already in the call (for example after a reconnect): resend state.
        socket.emit("call:state", toCallState(existing));
        return;
      }

      let call = existing;
      if (!call) {
        call = { id: randomUUID(), participants: new Map() };
      }
      if (call.participants.size >= MAX_CALL_PARTICIPANTS) {
        emitCallError("join", "call_full");
        return;
      }
      if (!existing) calls.set(roomCode, call);

      const media: CallMedia = parsed.data.media;
      const participant: CallParticipantPayload = {
        userId: socket.data.userId,
        displayName: access.displayName,
        media,
        muted: false,
        cameraOn: media === "video" && access.settings.allowCamera,
        joinedAt: Date.now(),
      };
      call.participants.set(socket.data.userId, participant);
      broadcastCallState(roomCode, call);
    })();
  });

  socket.on("call:leave", () => {
    if (!allowUserEvent(socket, "call:leave", 20, 10_000)) {
      emitCallError("leave", "rate_limited");
      return;
    }
    removeParticipantFromCall(roomCode, socket.data.userId);
  });

  socket.on("call:update", (payload) => {
    void (async () => {
      if (!allowUserEvent(socket, "call:update", 40, 10_000)) {
        emitCallError("update", "rate_limited");
        return;
      }
      const parsed = callUpdatePayloadSchema.safeParse(payload);
      if (!parsed.success) {
        emitCallError("update", "invalid_input");
        return;
      }
      const access = await verifyMember(socket);
      if (!access.ok) {
        emitCallError("update", toCallErrorCode(access.code));
        return;
      }
      const call = calls.get(roomCode);
      if (!call) {
        emitCallError("update", "call_not_active");
        return;
      }
      const participant = call.participants.get(socket.data.userId);
      if (!participant) {
        emitCallError("update", "not_in_call");
        return;
      }
      participant.muted = access.settings.allowMic ? parsed.data.muted : true;
      participant.cameraOn =
        participant.media === "video" && access.settings.allowCamera
          ? parsed.data.cameraOn
          : false;
      broadcastCallState(roomCode, call);
    })();
  });

  /** Shared authorization + relay for offer/answer SDP payloads. */
  const relaySdp = (kind: "offer" | "answer", payload: unknown): void => {
    void (async () => {
      if (!allowUserEvent(socket, `webrtc:${kind}`, 20, 10_000)) {
        emitCallError("signal", "rate_limited");
        return;
      }
      const parsed =
        kind === "offer"
          ? webrtcOfferPayloadSchema.safeParse(payload)
          : webrtcAnswerPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        emitCallError("signal", "invalid_input");
        return;
      }
      const access = await verifyMember(socket);
      if (!access.ok) {
        emitCallError("signal", toCallErrorCode(access.code));
        return;
      }
      const call = calls.get(roomCode);
      if (!call || call.id !== parsed.data.callId) {
        emitCallError("signal", "call_not_active");
        return;
      }
      if (!call.participants.has(socket.data.userId)) {
        emitCallError("signal", "not_in_call");
        return;
      }
      if (parsed.data.to === socket.data.userId) {
        emitCallError("signal", "invalid_input");
        return;
      }
      if (!call.participants.has(parsed.data.to)) {
        emitCallError("signal", "peer_not_found");
        return;
      }
      // A member who left the room must never receive signaling.
      if (!(await isOnlineRoomMember(roomId, parsed.data.to))) {
        removeParticipantFromCall(roomCode, parsed.data.to);
        emitCallError("signal", "peer_not_found");
        return;
      }
      const relay = { callId: call.id, from: socket.data.userId, sdp: parsed.data.sdp };
      if (kind === "offer") {
        io.to(userChannelFor(roomCode, parsed.data.to)).emit("webrtc:offer", relay);
      } else {
        io.to(userChannelFor(roomCode, parsed.data.to)).emit("webrtc:answer", relay);
      }
    })();
  };

  socket.on("webrtc:offer", (payload) => relaySdp("offer", payload));
  socket.on("webrtc:answer", (payload) => relaySdp("answer", payload));

  socket.on("webrtc:ice", (payload) => {
    void (async () => {
      if (!allowUserEvent(socket, "webrtc:ice", 100, 10_000)) {
        emitCallError("signal", "rate_limited");
        return;
      }
      const parsed = webrtcIcePayloadSchema.safeParse(payload);
      if (!parsed.success) {
        emitCallError("signal", "invalid_input");
        return;
      }
      const access = await verifyMember(socket);
      if (!access.ok) {
        emitCallError("signal", toCallErrorCode(access.code));
        return;
      }
      const call = calls.get(roomCode);
      if (!call || call.id !== parsed.data.callId) {
        emitCallError("signal", "call_not_active");
        return;
      }
      if (!call.participants.has(socket.data.userId)) {
        emitCallError("signal", "not_in_call");
        return;
      }
      if (parsed.data.to === socket.data.userId) {
        emitCallError("signal", "invalid_input");
        return;
      }
      if (!call.participants.has(parsed.data.to)) {
        emitCallError("signal", "peer_not_found");
        return;
      }
      if (!(await isOnlineRoomMember(roomId, parsed.data.to))) {
        removeParticipantFromCall(roomCode, parsed.data.to);
        emitCallError("signal", "peer_not_found");
        return;
      }
      const candidate: IceCandidatePayload = {
        candidate: parsed.data.candidate.candidate,
        sdpMid: parsed.data.candidate.sdpMid ?? null,
        sdpMLineIndex: parsed.data.candidate.sdpMLineIndex ?? null,
        usernameFragment: parsed.data.candidate.usernameFragment ?? null,
      };
      io.to(userChannelFor(roomCode, parsed.data.to)).emit("webrtc:ice", {
        callId: call.id,
        from: socket.data.userId,
        candidate,
      });
    })();
  });

  socket.on("disconnect", () => {
    void (async () => {
      try {
        const wentOffline = removePresence(roomCode, socket.data.userId, socket.id);
        if (wentOffline) removeParticipantFromCall(roomCode, socket.data.userId);
        clearRateLimitPrefix(`socket:${socket.id}:`);
        const remainingSockets = io.sockets.adapter.rooms.get(channel)?.size ?? 0;

        if (remainingSockets === 0) {
          snapshots.delete(roomCode);
          return;
        }

        if (wentOffline) {
          io.to(channel).emit(
            "chat:system",
            systemNotice("member_left", socket.data.displayName),
          );
        }
        await broadcastMembers(roomCode, roomId);
      } catch (error) {
        console.error("[socket] disconnect cleanup failed", error);
      }
    })();
  });
});

// ---- Room lifecycle watcher ----
// The web app changes Room.hostId / Room.isActive through the HTTP API (leave,
// close). This lightweight poll reads only rooms that currently have sockets
// and pushes host transfers and room closures to the connected clients.

interface RoomSnapshot {
  hostId: string;
  hostName: string;
  active: boolean;
  metaFingerprint: string;
  membersFingerprint: string;
}

const snapshots = new Map<string, RoomSnapshot>();
const POLL_INTERVAL_MS = 1000;
// Only public room channels (`room:CODE`). Private user channels
// (`room:CODE:user:USERID`) must never be treated as room codes.
const ROOM_CHANNEL_RE = /^room:([A-Z0-9]{8,12})$/;
let pollRunning = false;

async function pollRooms(): Promise<void> {
  if (pollRunning) return;
  pollRunning = true;
  try {
    const codes = new Set<string>();
    for (const roomName of io.of("/").adapter.rooms.keys()) {
      const match = ROOM_CHANNEL_RE.exec(roomName);
      if (match?.[1]) codes.add(match[1]);
    }
    if (codes.size === 0) return;

    const rooms = await getPrisma().room.findMany({
      where: { roomCode: { in: [...codes] } },
      select: {
        id: true,
        roomCode: true,
        title: true,
        hostId: true,
        isActive: true,
        status: true,
        host: { select: { displayName: true } },
        settings: {
          select: {
            allowChat: true,
            allowMic: true,
            allowCamera: true,
            allowMemberControl: true,
            requireApproval: true,
            maxMembers: true,
          },
        },
        members: { select: { userId: true, status: true } },
      },
    });
    const found = new Map(rooms.map((room) => [room.roomCode, room]));

    for (const code of codes) {
      const channel = channelFor(code);
      const room = found.get(code);
      const previous = snapshots.get(code);

      if (!room) {
        if (calls.has(code)) endCallForRoom(code, "room_closed");
        if (!previous || previous.active) {
          io.to(channel).emit("chat:system", systemNotice("room_closed"));
          io.to(channel).emit("room:closed", { roomCode: code });
        }
        // Keep an inactive snapshot so the close notice is not repeated on every tick.
        snapshots.set(code, {
          hostId: "",
          hostName: "",
          active: false,
          metaFingerprint: "",
          membersFingerprint: "",
        });
        continue;
      }

      const active = room.isActive && room.status === "ACTIVE";
      if (!active) {
        if (calls.has(code)) endCallForRoom(code, "room_closed");
        if (!previous || previous.active) {
          io.to(channel).emit("chat:system", systemNotice("room_closed"));
          io.to(channel).emit("room:closed", { roomCode: code });
        }
        snapshots.set(code, {
          hostId: room.hostId,
          hostName: room.host.displayName,
          active: false,
          metaFingerprint: "",
          membersFingerprint: "",
        });
        continue;
      }

      const settingsPayload = roomSettingsFromRecord(room.settings);
      const metaFingerprint = JSON.stringify({ title: room.title, settings: settingsPayload });
      const membersFingerprint = room.members
        .map((member) => `${member.userId}:${member.status}`)
        .sort()
        .join(",");

      if (previous && previous.metaFingerprint !== "" && previous.metaFingerprint !== metaFingerprint) {
        io.to(channel).emit("room:settings", {
          title: room.title,
          settings: settingsPayload,
        });
        const call = calls.get(code);
        if (call) {
          let callChanged = false;
          for (const participant of call.participants.values()) {
            if (!settingsPayload.allowMic && !participant.muted) {
              participant.muted = true;
              callChanged = true;
            }
            if (
              (!settingsPayload.allowCamera || participant.media !== "video") &&
              participant.cameraOn
            ) {
              participant.cameraOn = false;
              callChanged = true;
            }
          }
          if (callChanged) broadcastCallState(code, call);
        }
      }

      if (
        previous &&
        previous.membersFingerprint !== "" &&
        previous.membersFingerprint !== membersFingerprint
      ) {
        await broadcastMembers(code, room.id);
      }

      if (previous && previous.hostId !== room.hostId) {
        io.to(channel).emit("host:changed", {
          roomCode: code,
          hostId: room.hostId,
          hostName: room.host.displayName,
        });
        io.to(channel).emit(
          "chat:system",
          systemNotice("host_changed", room.host.displayName),
        );
        await broadcastMembers(code, room.id);
      }
      snapshots.set(code, {
        hostId: room.hostId,
        hostName: room.host.displayName,
        active: true,
        metaFingerprint,
        membersFingerprint,
      });
    }
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[socket] room watcher skipped a tick:", (error as Error).message);
    }
  } finally {
    pollRunning = false;
  }
}

const pollTimer = setInterval(() => {
  void pollRooms();
}, POLL_INTERVAL_MS);
// Do not keep the process alive only because of the watcher timer.
pollTimer.unref?.();

httpServer.listen(port, () => {
  console.log(`[socket] WatchRoom realtime server listening on port ${port}`);
  console.log(`[socket] allowed origins: ${ALLOWED_ORIGINS.join(", ")}`);
});

// Graceful shutdown for process managers and shared hosting restarts.
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[socket] ${signal} received, shutting down`);
  clearInterval(pollTimer);
  io.close(() => {
    httpServer.close(() => {
      if (process.env.DATABASE_URL) {
        getPrisma()
          .$disconnect()
          .catch(() => undefined)
          .finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
