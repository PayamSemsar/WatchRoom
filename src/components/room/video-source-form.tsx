"use client";

import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildVideoUrlFormSchema } from "@/lib/form-helpers";

interface VideoSourceFormValues {
  url: string;
}

interface VideoSourceFormProps {
  currentUrl: string | null;
  disabled: boolean;
  onLoad: (url: string) => void;
}

/** Host-only form for loading a video URL into the room. */
export function VideoSourceForm({ currentUrl, disabled, onLoad }: VideoSourceFormProps) {
  const { messages: m } = useI18n();
  const schema = useMemo(
    () =>
      buildVideoUrlFormSchema({
        invalid: m.videoUrl.invalid,
        tooLong: m.videoUrl.tooLong,
      }),
    [m.videoUrl.invalid, m.videoUrl.tooLong],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<VideoSourceFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { url: currentUrl ?? "" },
    mode: "onTouched",
  });

  // Keep the field in sync when the room video changes (for example after another host action).
  useEffect(() => {
    reset({ url: currentUrl ?? "" });
  }, [currentUrl, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const url = values.url.trim();
    onLoad(url);
    reset({ url });
    toast.success(m.videoUrl.loadedToast);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-2">
      <Label htmlFor="video-url">{m.videoUrl.label}</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="video-url"
          dir="ltr"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={m.videoUrl.placeholder}
          aria-invalid={errors.url ? "true" : "false"}
          aria-describedby={errors.url ? "video-url-error" : "video-url-hint"}
          className="flex-1"
          {...register("url")}
        />
        <Button type="submit" disabled={disabled || isSubmitting} className="shrink-0">
          {isSubmitting ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <Link2 aria-hidden="true" />
          )}
          <span>{isSubmitting ? m.videoUrl.submitting : m.videoUrl.submit}</span>
        </Button>
      </div>
      {errors.url ? (
        <p id="video-url-error" role="alert" className="text-xs text-red-300">
          {errors.url.message}
        </p>
      ) : (
        <p id="video-url-hint" className="text-xs text-muted-foreground">
          {m.videoUrl.hint}
        </p>
      )}
    </form>
  );
}
