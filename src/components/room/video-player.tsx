"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Film,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { formatMessage } from "@/lib/i18n";
import { computeTargetPosition, type VideoStatePayload } from "@/lib/socket-types";
import { cn } from "@/lib/utils";

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SEEK_TOLERANCE_SECONDS = 0.5;
const DRIFT_HARD_SECONDS = 0.75;
const DRIFT_CHECK_INTERVAL_MS = 2000;
const SEEK_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

interface VideoPlayerProps {
  video: VideoStatePayload;
  isHost: boolean;
  /** Members may control playback when the host allows it (room setting). */
  allowControl: boolean;
  connected: boolean;
  clockOffset: number;
  getServerNow: () => number;
  requestPlay: (position: number) => void;
  requestPause: (position: number) => void;
  requestSeek: (position: number) => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function clampTarget(state: VideoStatePayload, serverNow: number, duration: number): number {
  const raw = computeTargetPosition(state, serverNow);
  if (Number.isFinite(duration) && duration > 0) {
    return Math.min(raw, Math.max(0, duration - 0.05));
  }
  return raw;
}

/**
 * Custom HTML5 video player driven by the authoritative room state.
 * Host actions are sent to the server; every client then follows the state
 * using the corrected server clock.
 */
export function VideoPlayer({
  video,
  isHost,
  allowControl,
  connected,
  clockOffset,
  getServerNow,
  requestPlay,
  requestPause,
  requestSeek,
}: VideoPlayerProps) {
  const { messages: m } = useI18n();

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const latestStateRef = useRef<VideoStatePayload>(video);
  const seekValueRef = useRef(0);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlayingLocal, setIsPlayingLocal] = useState(false);
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekValue, setSeekValue] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isWaiting, setIsWaiting] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);

  const hasVideo = Boolean(video.videoUrl);
  const canControlRole = isHost || allowControl;
  const canControl = canControlRole && connected && hasVideo;

  const applyState = useCallback(
    (state: VideoStatePayload, el: HTMLVideoElement): void => {
      if (!state.videoUrl) return;
      const target = clampTarget(state, getServerNow(), el.duration);
      const diff = el.currentTime - target;

      if (state.isPlaying) {
        if (Math.abs(diff) > SEEK_TOLERANCE_SECONDS) el.currentTime = target;
        if (el.paused) {
          void el
            .play()
            .then(() => setNeedsGesture(false))
            .catch((error: unknown) => {
              if (error instanceof DOMException && error.name === "NotAllowedError") {
                setNeedsGesture(true);
              }
            });
        }
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(diff) > SEEK_TOLERANCE_SECONDS) el.currentTime = target;
      }
    },
    [getServerNow],
  );

  // Apply authoritative state whenever it changes (or after the clock offset is refined).
  useEffect(() => {
    latestStateRef.current = video;
    if (!video.videoUrl) {
      setCurrentTime(0);
      setDuration(0);
      setIsPlayingLocal(false);
      return;
    }
    const el = videoRef.current;
    if (el && el.readyState >= 1) applyState(video, el);
  }, [video, clockOffset, applyState]);

  // Reset playback UI when the video source changes.
  useEffect(() => {
    setVideoError(false);
    setNeedsGesture(false);
    setIsWaiting(Boolean(video.videoUrl));
    setCurrentTime(0);
    setDuration(0);
    setIsPlayingLocal(false);
    setIsSeeking(false);
  }, [video.videoUrl]);

  // Local audio settings are per viewer.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
    el.muted = muted;
  }, [muted, volume, video.videoUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (el) el.playbackRate = rate;
  }, [rate, video.videoUrl]);

  // Periodic drift check: if we are more than DRIFT_HARD_SECONDS off the
  // expected position, jump back to the correct time.
  useEffect(() => {
    if (!video.videoUrl) return;
    const id = window.setInterval(() => {
      const state = latestStateRef.current;
      const el = videoRef.current;
      if (!state.videoUrl || !state.isPlaying || !el || el.seeking || el.readyState < 1) {
        return;
      }
      const target = clampTarget(state, getServerNow(), el.duration);
      const diff = el.currentTime - target;
      if (Math.abs(diff) > DRIFT_HARD_SECONDS) {
        el.currentTime = target;
      }
      if (el.paused && !needsGesture) {
        void el.play().catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "NotAllowedError") {
            setNeedsGesture(true);
          }
        });
      }
    }, DRIFT_CHECK_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [video.videoUrl, getServerNow, needsGesture]);

  // Track fullscreen state.
  useEffect(() => {
    const handleChange = (): void => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", handleChange);
    return () => document.removeEventListener("fullscreenchange", handleChange);
  }, []);

  const togglePlayback = (): void => {
    const el = videoRef.current;
    if (!el || !canControl) return;
    if (el.paused || el.ended) {
      requestPlay(el.ended ? 0 : el.currentTime);
    } else {
      requestPause(el.currentTime);
    }
  };

  const retryPlayback = (): void => {
    const el = videoRef.current;
    const state = latestStateRef.current;
    setNeedsGesture(false);
    if (el && state.videoUrl) applyState(state, el);
  };

  const handleVideoClick = (): void => {
    if (needsGesture) {
      retryPlayback();
      return;
    }
    if (canControlRole) togglePlayback();
  };

  const reloadVideo = (): void => {
    const el = videoRef.current;
    if (!el) return;
    setVideoError(false);
    setIsWaiting(true);
    el.load();
  };

  const handleSeekStart = (): void => {
    if (!canControl) return;
    const el = videoRef.current;
    const start = el ? el.currentTime : 0;
    seekValueRef.current = start;
    setSeekValue(start);
    setIsSeeking(true);
  };

  const handleSeekChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) return;
    seekValueRef.current = value;
    setSeekValue(value);
  };

  const commitSeek = (): void => {
    if (!canControl) {
      setIsSeeking(false);
      return;
    }
    const max = duration > 0 ? duration : Number.POSITIVE_INFINITY;
    const value = Math.min(Math.max(0, seekValueRef.current), max);
    setIsSeeking(false);
    requestSeek(value);
  };

  const handleSeekKeyUp = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (SEEK_KEYS.has(event.key)) commitSeek();
  };

  const toggleMute = (): void => {
    if (muted || volume === 0) {
      setMuted(false);
      if (volume === 0) setVolume(0.6);
    } else {
      setMuted(true);
    }
  };

  const handleVolumeChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) return;
    setVolume(value);
    setMuted(value === 0);
  };

  const handleRateChange = (event: React.ChangeEvent<HTMLSelectElement>): void => {
    const value = Number(event.target.value);
    if (Number.isFinite(value) && value > 0) setRate(value);
  };

  const toggleFullscreen = (): void => {
    const container = containerRef.current;
    if (!container) return;
    void (async () => {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else {
          await container.requestFullscreen();
        }
      } catch {
        // Fullscreen can be blocked by the browser; ignore.
      }
    })();
  };

  const displayDuration = duration > 0 ? duration : 0;
  const displayTime = isSeeking ? seekValue : currentTime;
  const sliderValue = Math.min(displayTime, displayDuration);
  const playLabel = isPlayingLocal ? m.video.pause : m.video.play;
  const fullscreenLabel = isFullscreen ? m.video.exitFullscreen : m.video.fullscreen;
  const muteLabel = muted || volume === 0 ? m.video.unmute : m.video.mute;

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={m.video.playerLabel}
      className={cn(
        "relative flex w-full flex-col overflow-hidden rounded-xl bg-black ring-1 ring-white/10",
        isFullscreen && "h-full rounded-none ring-0",
      )}
    >
      <div
        className={cn(
          "relative w-full bg-black",
          isFullscreen ? "min-h-0 flex-1" : "aspect-video",
        )}
      >
        {hasVideo ? (
          <video
            ref={videoRef}
            src={video.videoUrl ?? undefined}
            className="h-full w-full object-contain"
            playsInline
            preload="metadata"
            controls={false}
            onClick={handleVideoClick}
            onLoadStart={() => setIsWaiting(true)}
            onWaiting={() => setIsWaiting(true)}
            onCanPlay={() => setIsWaiting(false)}
            onPlaying={() => {
              setIsPlayingLocal(true);
              setIsWaiting(false);
              setNeedsGesture(false);
            }}
            onPlay={() => setIsPlayingLocal(true)}
            onPause={() => setIsPlayingLocal(false)}
            onEnded={() => setIsPlayingLocal(false)}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onDurationChange={(event) => {
              const value = event.currentTarget.duration;
              setDuration(Number.isFinite(value) ? value : 0);
            }}
            onLoadedMetadata={(event) => {
              const el = event.currentTarget;
              el.playbackRate = rate;
              const state = latestStateRef.current;
              if (state.videoUrl) applyState(state, el);
            }}
            onError={() => {
              setVideoError(true);
              setIsWaiting(false);
              setNeedsGesture(false);
            }}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-white/5 text-violet-200 ring-1 ring-white/10">
              <Film className="size-6" aria-hidden="true" />
            </span>
            <p className="text-sm text-muted-foreground">{m.video.noVideo}</p>
            {isHost ? (
              <p className="max-w-sm text-xs text-muted-foreground/80">
                {m.video.noVideoHostHint}
              </p>
            ) : null}
          </div>
        )}

        {hasVideo && isWaiting && !videoError && !needsGesture ? (
          <div
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40"
            role="status"
          >
            <Loader2 className="size-7 animate-spin text-white/90" aria-hidden="true" />
            <span className="text-xs text-white/80">{m.video.loading}</span>
          </div>
        ) : null}

        {hasVideo && videoError ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 p-4 text-center"
          >
            <AlertTriangle className="size-8 text-amber-300" aria-hidden="true" />
            <p className="max-w-sm text-sm font-medium text-white">{m.video.error}</p>
            <Button type="button" variant="secondary" size="sm" onClick={reloadVideo}>
              <RotateCcw aria-hidden="true" />
              <span>{m.video.retry}</span>
            </Button>
          </div>
        ) : null}

        {hasVideo && needsGesture && !videoError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-4">
            <Button type="button" onClick={retryPlayback}>
              <Play aria-hidden="true" />
              <span>{m.video.joinPlayback}</span>
            </Button>
          </div>
        ) : null}
      </div>

      {hasVideo ? (
        <div className="border-t border-white/10 bg-slate-950/85 px-3 py-2.5 backdrop-blur-xl">
          {/* Row 1: play + time + seek */}
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 text-white hover:bg-white/10"
              onClick={togglePlayback}
              disabled={!canControl}
              aria-label={playLabel}
              title={!canControlRole ? m.video.hostOnly : undefined}
            >
              {isPlayingLocal ? (
                <Pause className="size-5" aria-hidden="true" />
              ) : (
                <Play className="size-5" aria-hidden="true" />
              )}
            </Button>

            <span
              dir="ltr"
              className="shrink-0 font-mono text-[11px] tabular-nums text-white/80 sm:text-xs"
            >
              {formatMessage(m.video.timeDisplay, {
                current: formatTime(displayTime),
                duration: formatTime(displayDuration),
              })}
            </span>

            <input
              dir="ltr"
              type="range"
              min={0}
              max={displayDuration}
              step={0.1}
              value={sliderValue}
              disabled={!canControl || displayDuration <= 0}
              aria-label={m.video.seek}
              onChange={handleSeekChange}
              onPointerDown={handleSeekStart}
              onPointerUp={commitSeek}
              onPointerCancel={commitSeek}
              onKeyUp={handleSeekKeyUp}
              onBlur={() => {
                if (isSeeking) commitSeek();
              }}
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          {/* Row 2: volume + rate + fullscreen */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-white hover:bg-white/10"
                onClick={toggleMute}
                aria-label={muteLabel}
                title={muteLabel}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="size-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="size-4" aria-hidden="true" />
                )}
              </Button>
              <input
                dir="ltr"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label={m.video.volume}
                onChange={handleVolumeChange}
                className="h-1.5 w-20 cursor-pointer accent-violet-400 sm:w-24"
              />
            </div>

            {!canControlRole ? (
              <span className="order-last w-full text-[11px] text-muted-foreground/80 sm:order-none sm:w-auto">
                {m.video.hostOnly}
              </span>
            ) : null}

            <div className="flex items-center gap-2">
              <select
                aria-label={m.video.playbackRate}
                value={rate}
                onChange={handleRateChange}
                className="h-8 rounded-lg border border-white/10 bg-slate-900/80 px-2 text-xs font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                {PLAYBACK_RATES.map((option) => (
                  <option key={option} value={option}>
                    {formatMessage(m.video.rateValue, { rate: String(option) })}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-white hover:bg-white/10"
                onClick={toggleFullscreen}
                aria-label={fullscreenLabel}
                title={fullscreenLabel}
              >
                {isFullscreen ? (
                  <Minimize className="size-4" aria-hidden="true" />
                ) : (
                  <Maximize className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
