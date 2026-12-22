// Client-safe re-exports so form components do not import node-only modules.
import { z } from "zod";
import { isSafeHttpUrl, LIMITS } from "./validation";

export {
  buildDisplayNameSchema,
  buildOptionalPasswordSchema,
  buildRoomTitleSchema,
  isSafeHttpUrl,
  LIMITS,
} from "./validation";

export interface VideoUrlFormMessages {
  invalid: string;
  tooLong: string;
}

/** Client-side mirror of the server video URL check (http/https only). */
export function buildVideoUrlFormSchema(messages: VideoUrlFormMessages) {
  return z.object({
    url: z.string().superRefine((value, ctx) => {
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        ctx.addIssue({ code: "custom", message: messages.invalid });
      } else if (trimmed.length > LIMITS.videoUrlMax) {
        ctx.addIssue({ code: "custom", message: messages.tooLong });
      } else if (!isSafeHttpUrl(trimmed)) {
        ctx.addIssue({ code: "custom", message: messages.invalid });
      }
    }),
  });
}

/** Same as extractRoomCode, duplicated without node:crypto so it can run in the browser. */
export function extractRoomCodeSafe(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  const normalize = (raw: string): string | null => {
    const code = raw.trim().toUpperCase();
    return /^[A-Z0-9]{8,12}$/.test(code) ? code : null;
  };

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
      return normalize(decodeURIComponent(candidate));
    } catch {
      return null;
    }
  }

  return normalize(trimmed);
}
