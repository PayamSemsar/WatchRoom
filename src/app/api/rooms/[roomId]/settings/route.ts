import type { NextRequest } from "next/server";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { normalizeRoomCode } from "@/lib/room-code";
import { updateRoomSettings } from "@/lib/rooms";
import { isSameOriginRequest } from "@/lib/security";
import { getCurrentUser } from "@/lib/session";
import { roomSettingsUpdateRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Host-only: updates the room title and room settings. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonError("csrf_rejected", 403);
  }

  const ip = getClientIp(request);
  const limit = rateLimit(
    `update-settings:${ip}`,
    RATE_LIMITS.updateSettings.limit,
    RATE_LIMITS.updateSettings.windowMs,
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

  const parsed = roomSettingsUpdateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "form";
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
    }
    return jsonError("invalid_input", 400, { fieldErrors });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return jsonError("unauthorized", 401);

    const result = await updateRoomSettings(roomCode, user.id, {
      title: parsed.data.title,
      allowChat: parsed.data.allowChat,
      allowMic: parsed.data.allowMic,
      allowCamera: parsed.data.allowCamera,
      allowMemberControl: parsed.data.allowMemberControl,
      requireApproval: parsed.data.requireApproval,
      maxMembers: parsed.data.maxMembers,
    });

    if (result.status === "not_found") return jsonError("room_not_found", 404);
    if (result.status === "forbidden") return jsonError("forbidden", 403);

    return jsonOk({
      room: {
        roomCode,
        title: result.title,
        settings: result.settings,
      },
    });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/rooms/:roomId/settings] failed", error);
    return jsonError("server_error", 500);
  }
}
