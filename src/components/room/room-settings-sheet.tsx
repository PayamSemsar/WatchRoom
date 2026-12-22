"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Save } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { UpdateRoomSettingsSuccess } from "@/lib/api-types";
import { postJson } from "@/lib/client-api";
import {
  buildRoomSettingsFormSchema,
  type RoomSettingsFormValues,
} from "@/lib/form-schemas";
import { LIMITS } from "@/lib/form-helpers";
import type { RoomMetaPayload, RoomSettingsPayload } from "@/lib/socket-types";
import { cn } from "@/lib/utils";

interface RoomSettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomCode: string;
  title: string | null;
  settings: RoomSettingsPayload;
  onSaved: (meta: RoomMetaPayload) => void;
}

function toFormValues(title: string | null, settings: RoomSettingsPayload): RoomSettingsFormValues {
  return {
    title: title ?? "",
    syncMode: settings.allowMemberControl ? "members" : "host",
    allowChat: settings.allowChat,
    allowMic: settings.allowMic,
    allowCamera: settings.allowCamera,
    requireApproval: settings.requireApproval,
    maxMembers: settings.maxMembers,
  };
}

/** Host-only room settings form inside a bottom sheet. Server re-checks the host. */
export function RoomSettingsSheet({
  open,
  onOpenChange,
  roomCode,
  title,
  settings,
  onSaved,
}: RoomSettingsSheetProps) {
  const { messages: m } = useI18n();
  const [formError, setFormError] = useState<string | null>(null);

  const schema = useMemo(
    () => buildRoomSettingsFormSchema(m.room.settings.validation),
    [m.room.settings.validation],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RoomSettingsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: toFormValues(title, settings),
    mode: "onTouched",
  });

  useEffect(() => {
    if (open) {
      reset(toFormValues(title, settings));
      setFormError(null);
    }
  }, [open, title, settings, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const payload = {
      title: values.title.trim(),
      allowChat: values.allowChat,
      allowMic: values.allowMic,
      allowCamera: values.allowCamera,
      allowMemberControl: values.syncMode === "members",
      requireApproval: values.requireApproval,
      maxMembers: values.maxMembers,
    };

    const result = await postJson<UpdateRoomSettingsSuccess>(
      `/api/rooms/${encodeURIComponent(roomCode)}/settings`,
      payload,
    );

    if (!result.ok) {
      if (result.fieldErrors) {
        const order = ["title", "syncMode", "allowChat", "allowMic", "allowCamera", "requireApproval", "maxMembers"];
        for (const key of order) {
          const message = result.fieldErrors[key]?.[0];
          if (message) {
            setFormError(message);
            return;
          }
        }
      }
      if (result.error === "forbidden") setFormError(m.room.settings.errors.forbidden);
      else if (result.error === "rate_limited") setFormError(m.room.settings.errors.rateLimited);
      else setFormError(m.room.settings.errors.generic);
      return;
    }

    onSaved({
      title: result.data.room.title,
      settings: result.data.room.settings,
    });
  });

  const checkboxClass =
    "size-4 shrink-0 rounded border-white/20 bg-white/5 accent-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={m.room.settings.close} className="sm:mx-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{m.room.settings.title}</SheetTitle>
          <SheetDescription>{m.room.settings.subtitle}</SheetDescription>
        </SheetHeader>
        <form
          onSubmit={onSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5 pt-2"
        >
          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
            >
              {formError}
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="settings-title">{m.room.settings.titleLabel}</Label>
            <Input
              id="settings-title"
              dir="auto"
              maxLength={LIMITS.roomTitleMax}
              placeholder={m.room.settings.titlePlaceholder}
              aria-invalid={errors.title ? "true" : "false"}
              aria-describedby={errors.title ? "settings-title-error" : undefined}
              {...register("title")}
            />
            {errors.title ? (
              <p id="settings-title-error" role="alert" className="text-xs text-red-300">
                {errors.title.message}
              </p>
            ) : null}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{m.room.settings.syncLabel}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  { value: "host", label: m.room.settings.syncHost },
                  { value: "members", label: m.room.settings.syncMembers },
                ] as const
              ).map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm transition-colors hover:bg-white/[0.06] has-[:checked]:border-violet-400/40 has-[:checked]:bg-violet-500/10"
                >
                  <input
                    type="radio"
                    value={option.value}
                    className="size-4 accent-violet-500"
                    {...register("syncMode")}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{m.room.settings.syncHint}</p>
          </fieldset>

          <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
            {(
              [
                { name: "allowChat", label: m.room.settings.allowChat, hint: m.room.settings.allowChatHint },
                { name: "allowMic", label: m.room.settings.allowMic, hint: m.room.settings.allowMicHint },
                { name: "allowCamera", label: m.room.settings.allowCamera, hint: m.room.settings.allowCameraHint },
                {
                  name: "requireApproval",
                  label: m.room.settings.requireApproval,
                  hint: m.room.settings.requireApprovalHint,
                },
              ] as const
            ).map((item) => (
              <label key={item.name} className="flex cursor-pointer items-start gap-2.5">
                <input type="checkbox" className={cn(checkboxClass, "mt-0.5")} {...register(item.name)} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{item.hint}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="settings-max-members">{m.room.settings.maxMembers}</Label>
            <Input
              id="settings-max-members"
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={LIMITS.maxMembersMin}
              max={LIMITS.maxMembersMax}
              step={1}
              aria-invalid={errors.maxMembers ? "true" : "false"}
              aria-describedby={
                errors.maxMembers ? "settings-max-members-error" : "settings-max-members-hint"
              }
              {...register("maxMembers", { valueAsNumber: true })}
            />
            {errors.maxMembers ? (
              <p id="settings-max-members-error" role="alert" className="text-xs text-red-300">
                {errors.maxMembers.message}
              </p>
            ) : (
              <p id="settings-max-members-hint" className="text-xs text-muted-foreground">
                {m.room.settings.maxMembersHint}
              </p>
            )}
          </div>

          <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-white/10 bg-slate-950/95 pt-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {m.room.settings.close}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Save aria-hidden="true" />
              )}
              <span>{isSubmitting ? m.room.settings.saving : m.room.settings.save}</span>
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
