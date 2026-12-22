import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { isDatabaseUnavailable } from "@/lib/prisma";
import { getClientIp, RATE_LIMITS, rateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns the signed-in guest profile, or null when there is no session. */
export async function GET(request: NextRequest): Promise<Response> {
  const ip = getClientIp(request);
  const limit = rateLimit(
    `session:${ip}`,
    RATE_LIMITS.session.limit,
    RATE_LIMITS.session.windowMs,
  );
  if (!limit.success) {
    return jsonError("rate_limited", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return jsonOk({ user: null });
    return jsonOk({
      user: {
        id: user.id,
        displayName: user.displayName,
        authProvider: user.authProvider,
      },
    });
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return jsonError("database_unavailable", 503);
    }
    console.error("[api/auth/session] failed", error);
    return jsonError("server_error", 500);
  }
}
