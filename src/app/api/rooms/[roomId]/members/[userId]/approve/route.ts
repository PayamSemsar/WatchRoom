import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { normalizeRoomCode } from "@/lib/room-code";
import { approveMember } from "@/lib/rooms";
import { isSameOriginRequest } from "@/lib/security";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Host-only: approves a pending join request for this room. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roomId: string; userId: string }> },
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonError("csrf_rejected", 403);
  }

  const ip = getClientIp(request);
  const limit = rateLimit(
    `manage-members:${ip}`,
    RATE_LIMITS.manageMembers.limit,
    RATE_LIMITS.manageMembers.windowMs,
  );
  if (!limit.success) {
    return jsonError("rate_limited", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const { roomId, userId } = await context.params;
  const roomCode = normalizeRoomCode(roomId);
  if (!roomCode) return jsonError("room_not_found", 404);
  const targetUserId = userId.trim();
  if (targetUserId.length === 0 || targetUserId.length > 64) {
    return jsonError("invalid_input", 400);
  }

  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("unauthorized", 401);

    const result = await approveMember(roomCode, user.id, targetUserId);
    if (result.status === "not_found") return jsonError("room_not_found", 404);
    if (result.status === "forbidden") return jsonError("forbidden", 403);
    if (result.status === "not_a_member") return jsonError("not_a_member", 404);
    if (result.status === "room_full") return jsonError("room_full", 409);

    return jsonOk({ approved: true, changed: result.changed });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/rooms/:roomId/members/:userId/approve] failed", error);
    return jsonError("server_error", 500);
  }
}
