"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Clock, DoorOpen, KeyRound, Loader2, LogIn, Users } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  ApiErrorCode,
  CheckRoomSuccess,
  JoinRoomPendingSuccess,
  JoinRoomSuccess,
  PublicRoomDto,
} from "@/lib/api-types";
import { getJson, postJson } from "@/lib/client-api";
import { buildJoinRoomFormSchema, type JoinRoomFormValues } from "@/lib/form-schemas";
import { extractRoomCodeSafe } from "@/lib/form-helpers";
import { readGuestSession, saveGuestSession } from "@/lib/guest-session";

type LookupState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; room: PublicRoomDto }
  | { status: "not_found" }
  | { status: "error" };

export function JoinRoomForm() {
  const { locale, messages: m } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [formError, setFormError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupState>({ status: "idle" });
  const [pendingRoom, setPendingRoom] = useState<{ code: string; title: string | null } | null>(
    null,
  );
  const lookupAbort = useRef<AbortController | null>(null);

  const schema = useMemo(() => buildJoinRoomFormSchema(m.join.validation), [m.join.validation]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<JoinRoomFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { roomLink: "", displayName: "", password: "" },
    mode: "onTouched",
  });

  const roomLinkValue = watch("roomLink");

  useEffect(() => {
    return () => lookupAbort.current?.abort();
  }, []);

  // Prefill from the cached guest session and from ?room=CODE.
  useEffect(() => {
    const cached = readGuestSession();
    const roomParam = searchParams.get("room") ?? "";
    const codeFromParam = roomParam ? extractRoomCodeSafe(roomParam) : null;
    reset({
      roomLink: codeFromParam ?? roomParam,
      displayName: cached?.displayName ?? "",
      password: "",
    });
  }, [reset, searchParams]);

  const lookupRoom = async (rawInput: string): Promise<void> => {
    const code = extractRoomCodeSafe(rawInput);
    lookupAbort.current?.abort();
    if (!code) {
      setLookup({ status: "idle" });
      return;
    }

    const controller = new AbortController();
    lookupAbort.current = controller;
    setLookup({ status: "loading" });

    const result = await getJson<CheckRoomSuccess>(
      `/api/rooms/${encodeURIComponent(code)}`,
      controller.signal,
    );
    if (controller.signal.aborted) return;

    if (result.ok) {
      setLookup({ status: "found", room: result.data.room });
    } else if (result.error === "room_not_found") {
      setLookup({ status: "not_found" });
    } else {
      setLookup({ status: "error" });
    }
  };

  const requiresPassword = lookup.status === "found" && lookup.room.hasPassword;
  const hidePassword = lookup.status === "found" && !lookup.room.hasPassword;

  const errorMessageFor = (code: ApiErrorCode | "network_error"): string => {
    switch (code) {
      case "room_not_found":
        return m.join.errors.roomNotFound;
      case "room_closed":
        return m.join.errors.roomClosed;
      case "wrong_password":
        return m.join.errors.wrongPassword;
      case "room_full":
        return m.join.errors.roomFull;
      case "rate_limited":
        return m.join.errors.rateLimited;
      case "database_unavailable":
      case "network_error":
        return m.join.errors.database;
      default:
        return m.join.errors.generic;
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const code = extractRoomCodeSafe(values.roomLink);
    if (!code) {
      setFormError(m.join.validation.roomInvalid);
      return;
    }

    if (requiresPassword && values.password.length === 0) {
      setFormError(m.join.validation.passwordRequired);
      toast.error(m.join.validation.passwordRequired);
      return;
    }

    const result = await postJson<JoinRoomSuccess | JoinRoomPendingSuccess>(
      `/api/rooms/${encodeURIComponent(code)}/join`,
      {
        displayName: values.displayName,
        password: values.password,
      },
    );

    if (!result.ok) {
      if (result.error === "wrong_password") setLookup({ status: "idle" });
      if (result.error === "room_not_found") setLookup({ status: "not_found" });
      const message = errorMessageFor(result.error);
      setFormError(message);
      toast.error(message);
      return;
    }

    saveGuestSession(result.data.session);
    if ("pending" in result.data && result.data.pending) {
      setPendingRoom({
        code: result.data.room.roomCode,
        title: result.data.room.title,
      });
      return;
    }
    toast.success(m.join.successToast);
    router.push(`/${locale}/room/${result.data.room.roomCode}`);
  });

  const handleRoomBlur = (): void => {
    if (roomLinkValue.trim().length > 0) void lookupRoom(roomLinkValue);
  };

  if (pendingRoom) {
    return (
      <Card className="animate-fade-up">
        <CardHeader className="items-center text-center">
          <span className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30">
            <Clock className="size-7" aria-hidden="true" />
          </span>
          <CardTitle className="text-xl">{m.join.pendingTitle}</CardTitle>
          <CardDescription>
            {pendingRoom.title ? `${pendingRoom.title} — ` : ""}
            {m.join.pendingSubtitle}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            className="flex-1"
            onClick={() => router.push(`/${locale}/room/${pendingRoom.code}`)}
          >
            <DoorOpen aria-hidden="true" />
            {m.join.pendingRetry}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            onClick={() => router.push(`/${locale}`)}
          >
            {m.common.backHome}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="animate-fade-up">
      <CardHeader>
        <CardTitle className="text-xl">{m.join.title}</CardTitle>
        <CardDescription>{m.join.subtitle}</CardDescription>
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
            <Label htmlFor="roomLink">
              {m.join.roomLinkOrId} <span aria-hidden="true" className="text-fuchsia-300">*</span>
            </Label>
            <Input
              id="roomLink"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={m.join.roomLinkPlaceholder}
              aria-required="true"
              aria-invalid={errors.roomLink ? "true" : "false"}
              aria-describedby={errors.roomLink ? "roomLink-error" : "roomLink-hint"}
              {...register("roomLink", {
                onBlur: handleRoomBlur,
                onChange: () => {
                  if (lookup.status !== "idle") setLookup({ status: "idle" });
                },
              })}
            />
            {errors.roomLink ? (
              <p id="roomLink-error" role="alert" className="text-xs text-red-300">
                {errors.roomLink.message}
              </p>
            ) : (
              <p id="roomLink-hint" className="text-xs text-muted-foreground">
                {m.join.roomIdHint}
              </p>
            )}

            {lookup.status === "loading" ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                {m.common.loading}
              </p>
            ) : null}

            {lookup.status === "not_found" ? (
              <p role="alert" className="flex items-center gap-1.5 text-xs text-red-300">
                <AlertCircle className="size-3.5" aria-hidden="true" />
                {m.join.errors.roomNotFound}
              </p>
            ) : null}

            {lookup.status === "found" ? (
              <div className="glass animate-fade-in flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <DoorOpen className="size-3.5 text-violet-300" aria-hidden="true" />
                  {lookup.room.title ?? m.room.title}
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Users className="size-3.5" aria-hidden="true" />
                  {m.room.memberCount.replace("{count}", String(lookup.room.memberCount))}
                </span>
                {lookup.room.hasPassword ? (
                  <Badge variant="warning">
                    <KeyRound className="size-3" aria-hidden="true" />
                    {m.room.passwordProtected}
                  </Badge>
                ) : null}
                {!lookup.room.isActive ? (
                  <Badge variant="danger">{m.room.statusClosed}</Badge>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="displayName">
              {m.join.displayName} <span aria-hidden="true" className="text-fuchsia-300">*</span>
            </Label>
            <Input
              id="displayName"
              autoComplete="nickname"
              placeholder={m.join.displayNamePlaceholder}
              aria-required="true"
              aria-invalid={errors.displayName ? "true" : "false"}
              aria-describedby={errors.displayName ? "displayName-error" : undefined}
              {...register("displayName")}
            />
            {errors.displayName ? (
              <p id="displayName-error" role="alert" className="text-xs text-red-300">
                {errors.displayName.message}
              </p>
            ) : null}
          </div>

          {!hidePassword ? (
            <div className="space-y-2">
              <Label htmlFor="password">
                {m.join.password}{" "}
                {requiresPassword ? (
                  <span aria-hidden="true" className="text-fuchsia-300">*</span>
                ) : null}
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder={m.join.passwordPlaceholder}
                aria-required={requiresPassword ? "true" : "false"}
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
                  {m.join.passwordHint}
                </p>
              )}
            </div>
          ) : null}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting || (lookup.status === "found" && !lookup.room.isActive)}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                <span>{m.join.submitting}</span>
              </>
            ) : (
              <>
                <LogIn aria-hidden="true" />
                <span>{m.join.submit}</span>
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
