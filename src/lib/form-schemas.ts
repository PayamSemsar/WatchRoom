import { z } from "zod";
import type { Messages } from "./i18n";
import {
  buildDisplayNameSchema,
  buildOptionalPasswordSchema,
  buildRoomTitleSchema,
  extractRoomCodeSafe,
  LIMITS,
} from "./form-helpers";

export interface CreateRoomFormValues {
  displayName: string;
  title: string;
  password: string;
}

export interface JoinRoomFormValues {
  roomLink: string;
  displayName: string;
  password: string;
}

export function buildCreateRoomFormSchema(m: Messages["create"]["validation"]) {
  return z.object({
    displayName: buildDisplayNameSchema({
      required: m.displayNameRequired,
      min: m.displayNameMin,
      max: m.displayNameMax,
      invalid: m.displayNameInvalid,
    }),
    title: buildRoomTitleSchema(m.roomTitleMax),
    password: buildOptionalPasswordSchema({
      min: m.passwordMin,
      max: m.passwordMax,
    }),
  });
}

export interface RoomSettingsFormValues {
  title: string;
  syncMode: "host" | "members";
  allowChat: boolean;
  allowMic: boolean;
  allowCamera: boolean;
  requireApproval: boolean;
  maxMembers: number;
}

export function buildRoomSettingsFormSchema(m: Messages["room"]["settings"]["validation"]) {
  return z.object({
    title: buildRoomTitleSchema(m.titleMax),
    syncMode: z.enum(["host", "members"]),
    allowChat: z.boolean(),
    allowMic: z.boolean(),
    allowCamera: z.boolean(),
    requireApproval: z.boolean(),
    maxMembers: z
      .number()
      .int()
      .min(LIMITS.maxMembersMin, m.maxMembersMin)
      .max(LIMITS.maxMembersMax, m.maxMembersMax),
  });
}

export function buildJoinRoomFormSchema(m: Messages["join"]["validation"]) {
  return z.object({
    roomLink: z.string().superRefine((value, ctx) => {
      if (value.trim().length === 0) {
        ctx.addIssue({ code: "custom", message: m.roomRequired });
        return;
      }
      if (extractRoomCodeSafe(value) === null) {
        ctx.addIssue({ code: "custom", message: m.roomInvalid });
      }
    }),
    displayName: buildDisplayNameSchema({
      required: m.displayNameRequired,
      min: m.displayNameMin,
      max: m.displayNameMax,
      invalid: m.displayNameInvalid,
    }),
    password: z.string().superRefine((value, ctx) => {
      if (value.length > 128) {
        ctx.addIssue({ code: "custom", message: m.passwordMax });
      }
    }),
  });
}
