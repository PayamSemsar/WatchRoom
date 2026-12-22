import "server-only";
import bcrypt from "bcryptjs";
import { Prisma, type Room, type RoomSettings, type RoomStatus } from "@prisma/client";
import { getPrisma } from "./prisma";
import { generateRoomCode } from "./room-code";
import type { RoomSettingsPayload } from "./socket-types";
import { roomSettingsFromRecord } from "./socket-types";

const BCRYPT_ROUNDS = 12;

export interface PublicRoom {
  roomCode: string;
  title: string | null;
  hasPassword: boolean;
  isActive: boolean;
  status: RoomStatus;
  hostName: string;
  memberCount: number;
  maxMembers: number;
  createdAt: string;
}

export function toPublicRoom(
  room: Room & { host: { displayName: string }; settings: RoomSettings | null },
  memberCount: number,
): PublicRoom {
  return {
    roomCode: room.roomCode,
    title: room.title,
    hasPassword: room.passwordHash !== null,
    isActive: room.isActive,
    status: room.status,
    hostName: room.host.displayName,
    memberCount,
    maxMembers: room.settings?.maxMembers ?? 20,
    createdAt: room.createdAt.toISOString(),
  };
}

export function isRoomHost(room: Pick<Room, "hostId">, userId: string): boolean {
  return room.hostId === userId;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

export interface CreateRoomInput {
  hostId: string;
  title: string;
  password: string;
}

/** Creates a room with the host as first member. Retries on room code collision. */
export async function createRoom(input: CreateRoomInput): Promise<Room> {
  const prisma = getPrisma();
  const passwordHash =
    input.password.length > 0 ? await bcrypt.hash(input.password, BCRYPT_ROUNDS) : null;
  const title = input.title.length > 0 ? input.title : null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const roomCode = generateRoomCode();
    try {
      return await prisma.room.create({
        data: {
          roomCode,
          title,
          hostId: input.hostId,
          passwordHash,
          members: {
            create: {
              userId: input.hostId,
              role: "HOST",
              status: "ONLINE",
            },
          },
          settings: { create: {} },
          videoSession: { create: {} },
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error) && attempt < 4) continue;
      throw error;
    }
  }
  throw new Error("Could not generate a unique room code");
}

export type FindRoomResult =
  | {
      status: "ok";
      room: Room & { host: { displayName: string }; settings: RoomSettings | null };
      memberCount: number;
    }
  | { status: "not_found" };

export async function findRoomByCode(roomCode: string): Promise<FindRoomResult> {
  const prisma = getPrisma();
  const room = await prisma.room.findUnique({
    where: { roomCode },
    include: {
      host: { select: { displayName: true } },
      settings: true,
      _count: { select: { members: { where: { status: "ONLINE" } } } },
    },
  });
  if (!room) return { status: "not_found" };

  const { _count, ...roomData } = room;
  return { status: "ok", room: roomData, memberCount: _count.members };
}

export type JoinRoomResult =
  | {
      status: "ok";
      room: Room & { host: { displayName: string }; settings: RoomSettings | null };
      memberCount: number;
      role: "HOST" | "MEMBER";
    }
  | { status: "pending"; room: Room & { host: { displayName: string }; settings: RoomSettings | null }; memberCount: number }
  | { status: "not_found" }
  | { status: "closed" }
  | { status: "wrong_password" }
  | { status: "room_full" };

export interface JoinRoomInput {
  roomCode: string;
  userId: string;
  password: string;
}

export async function joinRoom(input: JoinRoomInput): Promise<JoinRoomResult> {
  const prisma = getPrisma();
  const found = await findRoomByCode(input.roomCode);
  if (found.status === "not_found") return { status: "not_found" };

  const { room } = found;
  if (!room.isActive || room.status !== "ACTIVE") return { status: "closed" };

  if (room.passwordHash) {
    if (input.password.length === 0) return { status: "wrong_password" };
    const valid = await bcrypt.compare(input.password, room.passwordHash);
    if (!valid) return { status: "wrong_password" };
  }

  const existing = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId: input.userId } },
  });
  const alreadyOnline = existing?.status === "ONLINE";
  if (alreadyOnline) {
    const memberCount = await prisma.roomMember.count({
      where: { roomId: room.id, status: "ONLINE" },
    });
    return {
      status: "ok",
      room,
      memberCount,
      role: isRoomHost(room, input.userId) ? "HOST" : "MEMBER",
    };
  }

  const maxMembers = room.settings?.maxMembers ?? 20;
  if (found.memberCount >= maxMembers) {
    return { status: "room_full" };
  }

  const isHost = isRoomHost(room, input.userId);
  const needsApproval = Boolean(room.settings?.requireApproval) && !isHost;
  if (needsApproval) {
    if (existing?.status !== "PENDING") {
      await prisma.roomMember.upsert({
        where: { roomId_userId: { roomId: room.id, userId: input.userId } },
        create: {
          roomId: room.id,
          userId: input.userId,
          role: "MEMBER",
          status: "PENDING",
        },
        update: {
          role: "MEMBER",
          status: "PENDING",
          leftAt: null,
          lastSeenAt: new Date(),
        },
      });
    }
    return { status: "pending", room, memberCount: found.memberCount };
  }

  const role = isHost ? "HOST" : "MEMBER";
  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId: room.id, userId: input.userId } },
    create: {
      roomId: room.id,
      userId: input.userId,
      role,
      status: "ONLINE",
    },
    update: {
      role,
      status: "ONLINE",
      leftAt: null,
      lastSeenAt: new Date(),
    },
  });

  const memberCount = await prisma.roomMember.count({
    where: { roomId: room.id, status: "ONLINE" },
  });

  return { status: "ok", room, memberCount, role };
}

export type LeaveRoomResult =
  | { status: "ok"; hostChanged: { hostId: string; hostName: string } | null }
  | { status: "not_found" }
  | { status: "not_a_member" };

/**
 * Marks the member as offline. If the leaving member was the host, the oldest
 * active (ONLINE) member becomes the new host. The Socket.IO server watches
 * Room.hostId and tells everyone in the room about the change.
 */
export async function leaveRoom(
  roomCode: string,
  userId: string,
): Promise<LeaveRoomResult> {
  const prisma = getPrisma();
  const room = await prisma.room.findUnique({
    where: { roomCode },
    select: { id: true, hostId: true },
  });
  if (!room) return { status: "not_found" };

  const membership = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId } },
    select: { id: true },
  });
  if (!membership) return { status: "not_a_member" };

  await prisma.roomMember.update({
    where: { id: membership.id },
    data: {
      status: "OFFLINE",
      leftAt: new Date(),
      micEnabled: false,
      cameraOn: false,
      role: "MEMBER",
    },
  });

  if (room.hostId !== userId) return { status: "ok", hostChanged: null };

  const nextHost = await prisma.roomMember.findFirst({
    where: { roomId: room.id, status: "ONLINE", userId: { not: userId } },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    select: { userId: true, user: { select: { displayName: true } } },
  });
  if (!nextHost) return { status: "ok", hostChanged: null };

  await prisma.$transaction([
    prisma.room.update({
      where: { id: room.id },
      data: { hostId: nextHost.userId },
    }),
    prisma.roomMember.update({
      where: { roomId_userId: { roomId: room.id, userId: nextHost.userId } },
      data: { role: "HOST", status: "ONLINE", leftAt: null },
    }),
  ]);

  return {
    status: "ok",
    hostChanged: { hostId: nextHost.userId, hostName: nextHost.user.displayName },
  };
}

export type UpdateRoomSettingsResult =
  | { status: "ok"; title: string | null; settings: RoomSettingsPayload }
  | { status: "not_found" }
  | { status: "forbidden" };

export interface UpdateRoomSettingsInput {
  title: string;
  allowChat: boolean;
  allowMic: boolean;
  allowCamera: boolean;
  allowMemberControl: boolean;
  requireApproval: boolean;
  maxMembers: number;
}

/** Host-only room settings update. The host is always checked in the database. */
export async function updateRoomSettings(
  roomCode: string,
  userId: string,
  input: UpdateRoomSettingsInput,
): Promise<UpdateRoomSettingsResult> {
  const prisma = getPrisma();
  const room = await prisma.room.findUnique({
    where: { roomCode },
    select: { id: true, hostId: true },
  });
  if (!room) return { status: "not_found" };
  if (room.hostId !== userId) return { status: "forbidden" };

  const title = input.title.length > 0 ? input.title : null;
  const settingsData = {
    allowChat: input.allowChat,
    allowMic: input.allowMic,
    allowCamera: input.allowCamera,
    allowMemberControl: input.allowMemberControl,
    requireApproval: input.requireApproval,
    maxMembers: input.maxMembers,
  };

  const [, settings] = await prisma.$transaction([
    prisma.room.update({ where: { id: room.id }, data: { title } }),
    prisma.roomSettings.upsert({
      where: { roomId: room.id },
      create: { roomId: room.id, ...settingsData },
      update: settingsData,
    }),
  ]);

  return { status: "ok", title, settings: roomSettingsFromRecord(settings) };
}

export type MemberDecisionResult =
  | { status: "ok"; changed: boolean }
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "not_a_member" }
  | { status: "room_full" };

/** Host-only: approves a PENDING join request (sets the member ONLINE). */
export async function approveMember(
  roomCode: string,
  hostId: string,
  targetUserId: string,
): Promise<MemberDecisionResult> {
  const prisma = getPrisma();
  const room = await prisma.room.findUnique({
    where: { roomCode },
    select: {
      id: true,
      hostId: true,
      isActive: true,
      status: true,
      settings: { select: { maxMembers: true } },
    },
  });
  if (!room) return { status: "not_found" };
  if (room.hostId !== hostId) return { status: "forbidden" };
  if (!room.isActive || room.status !== "ACTIVE") return { status: "not_found" };

  const member = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId: targetUserId } },
    select: { id: true, status: true },
  });
  if (!member) return { status: "not_a_member" };
  if (member.status !== "PENDING") return { status: "ok", changed: false };

  // Approval must not exceed the room's online member limit.
  const maxMembers = room.settings?.maxMembers ?? 20;
  const onlineCount = await prisma.roomMember.count({
    where: { roomId: room.id, status: "ONLINE" },
  });
  if (onlineCount >= maxMembers) return { status: "room_full" };

  await prisma.roomMember.update({
    where: { id: member.id },
    data: { status: "ONLINE", role: "MEMBER", leftAt: null, lastSeenAt: new Date() },
  });
  return { status: "ok", changed: true };
}

/** Host-only: rejects a PENDING join request (sets the member OFFLINE). */
export async function rejectMember(
  roomCode: string,
  hostId: string,
  targetUserId: string,
): Promise<MemberDecisionResult> {
  const prisma = getPrisma();
  const room = await prisma.room.findUnique({
    where: { roomCode },
    select: { id: true, hostId: true, isActive: true, status: true },
  });
  if (!room) return { status: "not_found" };
  if (room.hostId !== hostId) return { status: "forbidden" };
  if (!room.isActive || room.status !== "ACTIVE") return { status: "not_found" };

  const member = await prisma.roomMember.findUnique({
    where: { roomId_userId: { roomId: room.id, userId: targetUserId } },
    select: { id: true, status: true },
  });
  if (!member) return { status: "not_a_member" };
  if (member.status !== "PENDING") return { status: "ok", changed: false };

  await prisma.roomMember.update({
    where: { id: member.id },
    data: { status: "OFFLINE", role: "MEMBER", leftAt: new Date(), micEnabled: false, cameraOn: false },
  });
  return { status: "ok", changed: true };
}

export type CloseRoomResult =
  | { status: "ok" }
  | { status: "not_found" }
  | { status: "forbidden" };

/** Closes a room. The host check uses Room.hostId from the database. */
export async function closeRoom(
  roomCode: string,
  userId: string,
): Promise<CloseRoomResult> {
  const prisma = getPrisma();
  const room = await prisma.room.findUnique({
    where: { roomCode },
    select: { id: true, hostId: true, isActive: true, status: true },
  });
  if (!room) return { status: "not_found" };
  if (room.hostId !== userId) return { status: "forbidden" };
  if (!room.isActive && room.status === "CLOSED") return { status: "ok" };

  const now = new Date();
  await prisma.$transaction([
    prisma.room.update({
      where: { id: room.id },
      data: { isActive: false, status: "CLOSED" },
    }),
    prisma.videoSession.updateMany({
      where: { roomId: room.id },
      data: { isPlaying: false, lastSyncedAt: now },
    }),
  ]);
  return { status: "ok" };
}
