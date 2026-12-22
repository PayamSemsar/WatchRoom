import { createHash, randomBytes } from "node:crypto";

// Pure token helpers with no Next.js imports, so the standalone Socket.IO
// server can use the same session hashing as the web app.

export const SESSION_COOKIE = "wr_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function generateSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
