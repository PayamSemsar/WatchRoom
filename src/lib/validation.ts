import { z } from "zod";
import { sanitizePlainText } from "./sanitize";

// Letters (any script, including Persian), marks, digits, space, underscore, dot, hyphen.
// ZWNJ is allowed because Persian display names use it.
const DISPLAY_NAME_REGEX = /^[\p{L}\p{M}\p{N} _.\-\u200C]+$/u;
const ROOM_CODE_REGEX = /^[A-Z0-9]{8,12}$/;

export const LIMITS = {
  displayNameMin: 2,
  displayNameMax: 40,
  roomTitleMax: 80,
  passwordMin: 4,
  passwordMax: 64,
  videoUrlMax: 2048,
  chatMessageMax: 1000,
  maxMembersMin: 2,
  maxMembersMax: 20,
} as const;

export interface DisplayNameMessages {
  required: string;
  min: string;
  max: string;
  invalid: string;
}

export const defaultDisplayNameMessages: DisplayNameMessages = {
  required: "Display name is required.",
  min: "Display name is too short.",
  max: "Display name is too long.",
  invalid: "Display name contains characters that are not allowed.",
};

export function buildDisplayNameSchema(messages: DisplayNameMessages) {
  return z
    .string()
    .transform((value) => sanitizePlainText(value, 500))
    .pipe(
      z.string().superRefine((value, ctx) => {
        if (value.length === 0) {
          ctx.addIssue({ code: "custom", message: messages.required });
        } else if (value.length < LIMITS.displayNameMin) {
          ctx.addIssue({ code: "custom", message: messages.min });
        } else if (value.length > LIMITS.displayNameMax) {
          ctx.addIssue({ code: "custom", message: messages.max });
        } else if (!DISPLAY_NAME_REGEX.test(value)) {
          ctx.addIssue({ code: "custom", message: messages.invalid });
        }
      }),
    );
}

export function buildRoomTitleSchema(message: string) {
  return z
    .string()
    .transform((value) => sanitizePlainText(value, 500))
    .pipe(
      z.string().superRefine((value, ctx) => {
        if (value.length > LIMITS.roomTitleMax) {
          ctx.addIssue({ code: "custom", message });
        }
      }),
    );
}

export interface PasswordMessages {
  min: string;
  max: string;
}

export const defaultPasswordMessages: PasswordMessages = {
  min: "Password is too short.",
  max: "Password is too long.",
};

/** Optional password: an empty string means "no password". */
export function buildOptionalPasswordSchema(messages: PasswordMessages) {
  return z.string().superRefine((value, ctx) => {
    if (value.length === 0) return;
    if (value.length < LIMITS.passwordMin) {
      ctx.addIssue({ code: "custom", message: messages.min });
    } else if (value.length > LIMITS.passwordMax) {
      ctx.addIssue({ code: "custom", message: messages.max });
    }
  });
}

export const displayNameSchema = buildDisplayNameSchema(defaultDisplayNameMessages);
export const roomTitleSchema = buildRoomTitleSchema("Room title is too long.");
export const optionalPasswordSchema = buildOptionalPasswordSchema(defaultPasswordMessages);

export const roomCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(
    z.string().regex(ROOM_CODE_REGEX, "Invalid room ID."),
  );

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Video URLs are only allowed to use http or https. */
export function buildVideoUrlSchema(message: string) {
  return z
    .string()
    .trim()
    .max(LIMITS.videoUrlMax, message)
    .refine(isSafeHttpUrl, { message });
}

export const videoUrlSchema = buildVideoUrlSchema("Video URL must be a valid http(s) URL.");

const localeSchema = z.enum(["fa", "en"]).default("fa");

export const createRoomRequestSchema = z.object({
  displayName: displayNameSchema,
  title: roomTitleSchema.optional().default(""),
  password: optionalPasswordSchema.optional().default(""),
  locale: localeSchema,
});

export const joinRoomRequestSchema = z.object({
  displayName: displayNameSchema,
  password: z.string().max(128).optional().default(""),
});

export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;
export type JoinRoomRequest = z.infer<typeof joinRoomRequestSchema>;

/** Host-only room settings update (title, sync control, chat, media, approval, capacity). */
export const roomSettingsUpdateRequestSchema = z.object({
  title: buildRoomTitleSchema("Room title is too long."),
  allowChat: z.boolean(),
  allowMic: z.boolean(),
  allowCamera: z.boolean(),
  allowMemberControl: z.boolean(),
  requireApproval: z.boolean(),
  maxMembers: z
    .number()
    .int()
    .min(LIMITS.maxMembersMin, "Too few members.")
    .max(LIMITS.maxMembersMax, "Too many members."),
});

export type RoomSettingsUpdateRequest = z.infer<typeof roomSettingsUpdateRequestSchema>;
