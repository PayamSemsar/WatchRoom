import { randomInt } from "node:crypto";

// No ambiguous characters (0/O, 1/I/L) so room codes are easy to read aloud.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 8;

/** Generates a cryptographically secure room code (uppercase letters + digits). */
export function generateRoomCode(length: number = ROOM_CODE_LENGTH): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += ALPHABET.charAt(randomInt(0, ALPHABET.length));
  }
  return code;
}

/** Uppercases and trims a room code. Returns null when it is malformed. */
export function normalizeRoomCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  if (!/^[A-Z0-9]{8,12}$/.test(code)) return null;
  return code;
}

/**
 * Extracts a room code from either a full invite link or a raw room ID.
 * Returns null when nothing valid can be found.
 */
export function extractRoomCode(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const segments = url.pathname.split("/").filter(Boolean);
      const roomIndex = segments.findIndex(
        (segment) => segment.toLowerCase() === "room",
      );
      const candidate =
        roomIndex >= 0 ? segments[roomIndex + 1] : segments[segments.length - 1];
      if (!candidate) return null;
      return normalizeRoomCode(decodeURIComponent(candidate));
    } catch {
      return null;
    }
  }

  return normalizeRoomCode(trimmed);
}
