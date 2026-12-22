import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { normalizeRoomCode } from "@/lib/room-code";
import { closeRoom } from "@/lib/rooms";
import { isSameOriginRequest } from "@/lib/security";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Host-only: closes a room. The host check is done on the server from Room.hostId. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonError("csrf_rejected", 403);
  }

  const ip = getClientIp(request);
  const limit = rateLimit(
    `close-room:${ip}`,
    RATE_LIMITS.closeRoom.limit,
    RATE_LIMITS.closeRoom.windowMs,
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
    const user = await getCurrentUser();
    if (!user) return jsonError("unauthorized", 401);

    const result = await closeRoom(roomCode, user.id);
    if (result.status === "not_found") return jsonError("room_not_found", 404);
    if (result.status === "forbidden") return jsonError("forbidden", 403);

    return jsonOk({ closed: true });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/rooms/:roomId/close] failed", error);
    return jsonError("server_error", 500);
  }
}
