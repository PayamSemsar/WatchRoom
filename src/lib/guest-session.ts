// Client-side guest session cache.
// The real session token lives in an HttpOnly cookie; localStorage only keeps
// a profile snapshot so the UI can show the display name and stay in sync.

export const GUEST_SESSION_KEY = "watchroom.guestSession";

export interface GuestSessionInfo {
  userId: string;
  displayName: string;
  savedAt: string;
}

export function saveGuestSession(info: { userId: string; displayName: string }): void {
  try {
    const value: GuestSessionInfo = {
      userId: info.userId,
      displayName: info.displayName,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(value));
  } catch {
    // Storage can be unavailable; the HttpOnly cookie still identifies the user.
  }
}

export function readGuestSession(): GuestSessionInfo | null {
  try {
    const raw = window.localStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "userId" in parsed &&
      "displayName" in parsed &&
      typeof parsed.userId === "string" &&
      typeof parsed.displayName === "string"
    ) {
      const savedAt =
        "savedAt" in parsed && typeof parsed.savedAt === "string" ? parsed.savedAt : "";
      return { userId: parsed.userId, displayName: parsed.displayName, savedAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearGuestSession(): void {
  try {
    window.localStorage.removeItem(GUEST_SESSION_KEY);
  } catch {
    // Ignore.
  }
}
