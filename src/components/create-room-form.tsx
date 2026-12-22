"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, CheckCircle2, DoorOpen, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ApiErrorCode, CreateRoomSuccess } from "@/lib/api-types";
import { postJson } from "@/lib/client-api";
import { buildCreateRoomFormSchema, type CreateRoomFormValues } from "@/lib/form-schemas";
import { readGuestSession, saveGuestSession } from "@/lib/guest-session";

interface CreatedRoom {
  roomCode: string;
  title: string | null;
  shareUrl: string;
}

export function CreateRoomForm() {
  const { locale, messages: m } = useI18n();
  const [created, setCreated] = useState<CreatedRoom | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const schema = useMemo(() => buildCreateRoomFormSchema(m.create.validation), [m.create.validation]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateRoomFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { displayName: "", title: "", password: "" },
    mode: "onTouched",
  });

  // Prefill the display name from the cached guest session after mount to
  // avoid a server/client hydration mismatch.
  useEffect(() => {
    const cached = readGuestSession();
    if (cached) reset({ displayName: cached.displayName, title: "", password: "" });
  }, [reset]);

  const errorMessageFor = (code: ApiErrorCode | "network_error"): string => {
    switch (code) {
      case "rate_limited":
        return m.create.errors.rateLimited;
      case "database_unavailable":
      case "network_error":
        return m.create.errors.database;
      default:
        return m.create.errors.generic;
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const result = await postJson<CreateRoomSuccess>("/api/rooms", {
      displayName: values.displayName,
      title: values.title,
      password: values.password,
      locale,
    });

    if (!result.ok) {
      const message = errorMessageFor(result.error);
      setFormError(message);
      toast.error(message);
      return;
    }

    saveGuestSession(result.data.session);
    setCreated({
      roomCode: result.data.room.roomCode,
      title: result.data.room.title,
      shareUrl: result.data.shareUrl,
    });
    toast.success(m.create.successTitle);
  });

  if (created) {
    return (
      <Card className="animate-fade-up">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex size-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
            <CheckCircle2 className="size-7" aria-hidden="true" />
          </span>
          <CardTitle className="text-xl">{m.create.successTitle}</CardTitle>
          <CardDescription>{m.create.successSubtitle}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {created.title ? (
            <p className="text-center text-sm font-medium text-foreground/90">{created.title}</p>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="share-link">{m.create.shareLink}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="share-link"
                readOnly
                dir="ltr"
                value={created.shareUrl}
                onFocus={(event) => event.currentTarget.select()}
                className="font-mono text-xs sm:text-sm"
              />
              <CopyButton
                value={created.shareUrl}
                label={m.common.copyLink}
                copiedLabel={m.common.copied}
                ariaLabel={m.a11y.copyLinkLabel}
                variant="secondary"
                className="shrink-0"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild className="flex-1">
              <Link href={`/${locale}/room/${created.roomCode}`}>
                <DoorOpen aria-hidden="true" />
                <span>{m.create.enterRoom}</span>
                <ArrowRight aria-hidden="true" className="rtl:rotate-180" />
              </Link>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => {
                setCreated(null);
                setFormError(null);
                reset({ displayName: readGuestSession()?.displayName ?? "", title: "", password: "" });
              }}
            >
              <Plus aria-hidden="true" />
              <span>{m.create.createAnother}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="animate-fade-up">
      <CardHeader>
        <CardTitle className="text-xl">{m.create.title}</CardTitle>
        <CardDescription>{m.create.subtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {formError ? (
            <div
              role="alert"
              aria-label={m.a11y.errorBanner}
              className="flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="displayName">
              {m.create.displayName} <span aria-hidden="true" className="text-fuchsia-300">*</span>
            </Label>
            <Input
              id="displayName"
              autoComplete="nickname"
              placeholder={m.create.displayNamePlaceholder}
              aria-required="true"
              aria-invalid={errors.displayName ? "true" : "false"}
              aria-describedby={errors.displayName ? "displayName-error" : "displayName-hint"}
              {...register("displayName")}
            />
            {errors.displayName ? (
              <p id="displayName-error" role="alert" className="text-xs text-red-300">
                {errors.displayName.message}
              </p>
            ) : (
              <p id="displayName-hint" className="text-xs text-muted-foreground">
                {m.create.displayNameHint}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="title">{m.create.roomTitle}</Label>
            <Input
              id="title"
              autoComplete="off"
              placeholder={m.create.roomTitlePlaceholder}
              aria-invalid={errors.title ? "true" : "false"}
              aria-describedby={errors.title ? "title-error" : undefined}
              {...register("title")}
            />
            {errors.title ? (
              <p id="title-error" role="alert" className="text-xs text-red-300">
                {errors.title.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">{m.create.password}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder={m.create.passwordPlaceholder}
              aria-invalid={errors.password ? "true" : "false"}
              aria-describedby={errors.password ? "password-error" : "password-hint"}
              {...register("password")}
            />
            {errors.password ? (
              <p id="password-error" role="alert" className="text-xs text-red-300">
                {errors.password.message}
              </p>
            ) : (
              <p id="password-hint" className="text-xs text-muted-foreground">
                {m.create.passwordHint}
              </p>
            )}
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                <span>{m.create.submitting}</span>
              </>
            ) : (
              <>
                <Plus aria-hidden="true" />
                <span>{m.create.submit}</span>
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
