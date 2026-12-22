import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { normalizeRoomCode } from "@/lib/room-code";
import { findRoomByCode, joinRoom, toPublicRoom } from "@/lib/rooms";
import { buildRoomShareUrl, isSameOriginRequest } from "@/lib/security";
import { establishSession, findOrCreateGuestUser } from "@/lib/session";
import { joinRoomRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonError("csrf_rejected", 403);
  }

  const ip = getClientIp(request);
  const limit = rateLimit(
    `join-room:${ip}`,
    RATE_LIMITS.joinRoom.limit,
    RATE_LIMITS.joinRoom.windowMs,
  );
  if (!limit.success) {
    return jsonError("rate_limited", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const { roomId } = await context.params;
  const roomCode = normalizeRoomCode(roomId);
  if (!roomCode) return jsonError("room_not_found", 404);

  const body = await readJsonBody(request);
  if (body === null) return jsonError("invalid_input", 400);

  const parsed = joinRoomRequestSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "form";
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
    }
    return jsonError("invalid_input", 400, { fieldErrors });
  }

  try {
    // Reject unknown or closed rooms before creating a guest user.
    const found = await findRoomByCode(roomCode);
    if (found.status === "not_found") return jsonError("room_not_found", 404);
    if (!found.room.isActive || found.room.status !== "ACTIVE") {
      return jsonError("room_closed", 410);
    }

    // Check the password before creating a guest user, so wrong guesses do not
    // leave unused User rows behind.
    if (found.room.passwordHash) {
      const passwordOk =
        parsed.data.password.length > 0 &&
        (await bcrypt.compare(parsed.data.password, found.room.passwordHash));
      if (!passwordOk) return jsonError("wrong_password", 403);
    }

    const { user, token } = await findOrCreateGuestUser(parsed.data.displayName);
    const result = await joinRoom({
      roomCode,
      userId: user.id,
      password: parsed.data.password,
    });

    if (result.status === "pending") {
      if (token) await establishSession(token);
      return jsonOk(
        {
          pending: true,
          room: toPublicRoom(result.room, result.memberCount),
          session: { userId: user.id, displayName: user.displayName },
        },
        202,
      );
    }

    if (result.status === "not_found") return jsonError("room_not_found", 404);
    if (result.status === "closed") return jsonError("room_closed", 410);
    if (result.status === "wrong_password") return jsonError("wrong_password", 403);
    if (result.status === "room_full") return jsonError("room_full", 409);

    if (token) await establishSession(token);

    const referer = request.headers.get("referer") ?? "";
    const localeSegment = /\/en(\/|$)/.test(referer) ? "en" : "fa";

    return jsonOk({
      room: toPublicRoom(result.room, result.memberCount),
      role: result.role,
      shareUrl: buildRoomShareUrl(result.room.roomCode, localeSegment, request),
      session: { userId: user.id, displayName: user.displayName },
    });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/rooms/:roomId/join] failed", error);
    return jsonError("server_error", 500);
  }
}
