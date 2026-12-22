import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { findRoomByCode, toPublicRoom } from "@/lib/rooms";
import { normalizeRoomCode } from "@/lib/room-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
): Promise<Response> {
  const ip = getClientIp(request);
  const limit = rateLimit(
    `check-room:${ip}`,
    RATE_LIMITS.checkRoom.limit,
    RATE_LIMITS.checkRoom.windowMs,
  );
  if (!limit.success) {
    return jsonError("rate_limited", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const { roomId } = await context.params;
  const roomCode = normalizeRoomCode(roomId);
  if (!roomCode) return jsonError("room_not_found", 404);

  try {
    const found = await findRoomByCode(roomCode);
    if (found.status === "not_found") return jsonError("room_not_found", 404);

    return jsonOk({
      room: toPublicRoom(found.room, found.memberCount),
    });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/rooms/:roomId] lookup failed", error);
    return jsonError("server_error", 500);
  }
}
