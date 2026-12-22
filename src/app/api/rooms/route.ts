import type { NextRequest } from "next/server";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest, buildRoomShareUrl } from "@/lib/security";
import { establishSession, findOrCreateGuestUser } from "@/lib/session";
import { createRoom } from "@/lib/rooms";
import { createRoomRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonError("csrf_rejected", 403);
  }

  const ip = getClientIp(request);
  const limit = rateLimit(
    `create-room:${ip}`,
    RATE_LIMITS.createRoom.limit,
    RATE_LIMITS.createRoom.windowMs,
  );
  if (!limit.success) {
    return jsonError("rate_limited", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const body = await readJsonBody(request);
  if (body === null) return jsonError("invalid_input", 400);

  const parsed = createRoomRequestSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "form";
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
    }
    return jsonError("invalid_input", 400, { fieldErrors });
  }

  try {
    const { user, token } = await findOrCreateGuestUser(parsed.data.displayName);
    if (token) await establishSession(token);

    const room = await createRoom({
      hostId: user.id,
      title: parsed.data.title,
      password: parsed.data.password,
    });

    return jsonOk(
      {
        room: {
          roomCode: room.roomCode,
          title: room.title,
          hasPassword: room.passwordHash !== null,
          isActive: room.isActive,
          createdAt: room.createdAt.toISOString(),
        },
        shareUrl: buildRoomShareUrl(room.roomCode, parsed.data.locale, request),
        session: { userId: user.id, displayName: user.displayName },
      },
      201,
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/rooms] create failed", error);
    return jsonError("server_error", 500);
  }
}
