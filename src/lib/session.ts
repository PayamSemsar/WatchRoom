import "server-only";
import { cookies } from "next/headers";
import type { User } from "@prisma/client";
import { getPrisma } from "./prisma";
import {
  generateSessionToken,
  hashSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from "./token";

export { generateSessionToken, hashSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS };

function cookieDomain(): string | undefined {
  const domain = process.env.SESSION_COOKIE_DOMAIN?.trim();
  return domain && domain.length > 0 ? domain : undefined;
}

/**
 * Guest sessions store a random token in an HttpOnly cookie. Only the SHA-256
 * hash of the token is saved on User.sessionHash, so a database leak cannot
 * be replayed as a login.
 *
 * OAuth can be added later: add a provider callback route that finds or links
 * a User by (authProvider, providerId) and then calls establishSession().
 */
export async function establishSession(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    domain: cookieDomain(),
  });
}

export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token || token.length < 32) return null;

  const prisma = getPrisma();
  return prisma.user.findUnique({
    where: { sessionHash: hashSessionToken(token) },
  });
}

export interface GuestSessionResult {
  user: User;
  token: string;
}

/**
 * Finds the current guest user or creates a new one with the given display
 * name. Returns the session token when a new user was created.
 */
export async function findOrCreateGuestUser(
  displayName: string,
): Promise<GuestSessionResult | { user: User; token: null }> {
  const existing = await getCurrentUser();
  if (existing) {
    const user =
      existing.displayName === displayName
        ? existing
        : await getPrisma().user.update({
            where: { id: existing.id },
            data: { displayName },
          });
    return { user, token: null };
  }

  const token = generateSessionToken();
  const user = await getPrisma().user.create({
    data: {
      displayName,
      authProvider: "GUEST",
      sessionHash: hashSessionToken(token),
    },
  });
  return { user, token };
}
