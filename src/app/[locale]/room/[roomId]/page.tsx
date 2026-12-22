import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Ban, LockKeyhole, SearchX, TriangleAlert } from "lucide-react";
import { RetryButton } from "@/components/retry-button";
import { RoomView, type RoomViewData } from "@/components/room-view";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/lib/i18n";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getPrisma, isDatabaseUnavailable } from "@/lib/prisma";
import { normalizeRoomCode } from "@/lib/room-code";
import { buildRoomShareUrl } from "@/lib/security";
import { getCurrentUser } from "@/lib/session";
import { roomSettingsFromRecord, type VideoStatePayload } from "@/lib/socket-types";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; roomId: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const validLocale: Locale = isLocale(locale) ? locale : "fa";
  const m = getMessages(validLocale);
  return {
    title: `${m.room.title} — ${m.common.appName}`,
    // Rooms are private: never index or follow them.
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: { index: false, follow: false },
    },
  };
}

function StateCard({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <section className="container flex justify-center py-16 sm:py-24">
      <div className="glass-strong flex w-full max-w-md animate-fade-up flex-col items-center p-8 text-center">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-200 ring-1 ring-white/10">
          {icon}
        </span>
        <h1 className="font-display text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>
        {children ? <div className="mt-6 flex flex-col gap-2 sm:flex-row">{children}</div> : null}
      </div>
    </section>
  );
}

export default async function RoomPage({
  params,
}: {
  params: Promise<{ locale: string; roomId: string }>;
}) {
  const { locale, roomId } = await params;
  if (!isLocale(locale)) notFound();
  const m = getMessages(locale);

  const roomCode = normalizeRoomCode(roomId);
  if (!roomCode) {
    return (
      <StateCard
        icon={<SearchX className="size-7" aria-hidden="true" />}
        title={m.room.notFoundTitle}
        subtitle={m.room.notFoundSubtitle}
      >
        <Button asChild>
          <Link href={`/${locale}/join`}>{m.room.goJoin}</Link>
        </Button>
      </StateCard>
    );
  }

  try {
    const user = await getCurrentUser();
    if (!user) {
      return (
        <StateCard
          icon={<LockKeyhole className="size-7" aria-hidden="true" />}
          title={m.room.forbiddenTitle}
          subtitle={m.room.forbiddenSubtitle}
        >
          <Button asChild>
            <Link href={`/${locale}/join?room=${roomCode}`}>{m.room.goJoin}</Link>
          </Button>
        </StateCard>
      );
    }

    const prisma = getPrisma();
    const room = await prisma.room.findUnique({
      where: { roomCode },
      include: {
        host: { select: { displayName: true } },
        settings: {
          select: {
            allowChat: true,
            allowMic: true,
            allowCamera: true,
            allowMemberControl: true,
            requireApproval: true,
            maxMembers: true,
          },
        },
        videoSession: {
          select: { videoUrl: true, position: true, isPlaying: true, lastSyncedAt: true },
        },
        members: { where: { userId: user.id }, take: 1 },
      },
    });

    if (!room) {
      return (
        <StateCard
          icon={<SearchX className="size-7" aria-hidden="true" />}
          title={m.room.notFoundTitle}
          subtitle={m.room.notFoundSubtitle}
        >
          <Button asChild>
            <Link href={`/${locale}/join`}>{m.room.goJoin}</Link>
          </Button>
        </StateCard>
      );
    }

    if (!room.isActive || room.status !== "ACTIVE") {
      return (
        <StateCard
          icon={<Ban className="size-7" aria-hidden="true" />}
          title={m.room.closedTitle}
          subtitle={m.room.closedSubtitle}
        >
          <Button asChild variant="secondary">
            <Link href={`/${locale}`}>{m.common.backHome}</Link>
          </Button>
        </StateCard>
      );
    }

    const membership = room.members[0];
    if (membership?.status === "PENDING") {
      return (
        <StateCard
          icon={<LockKeyhole className="size-7" aria-hidden="true" />}
          title={m.room.pendingTitle}
          subtitle={m.room.pendingSubtitle}
        >
          <RetryButton label={m.room.retry} />
          <Button asChild variant="secondary">
            <Link href={`/${locale}`}>{m.common.backHome}</Link>
          </Button>
        </StateCard>
      );
    }
    if (!membership || membership.status !== "ONLINE") {
      return (
        <StateCard
          icon={<LockKeyhole className="size-7" aria-hidden="true" />}
          title={m.room.forbiddenTitle}
          subtitle={m.room.forbiddenSubtitle}
        >
          <Button asChild>
            <Link href={`/${locale}/join?room=${roomCode}`}>{m.room.goJoin}</Link>
          </Button>
        </StateCard>
      );
    }

    const memberCount = await prisma.roomMember.count({
      where: { roomId: room.id, status: "ONLINE" },
    });

    const createdAtLabel = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
      dateStyle: "medium",
    }).format(room.createdAt);

    const initialVideo: VideoStatePayload = room.videoSession
      ? {
          videoUrl: room.videoSession.videoUrl,
          position: room.videoSession.position,
          isPlaying: room.videoSession.isPlaying,
          serverTime: room.videoSession.lastSyncedAt.getTime(),
          action: "initial",
        }
      : {
          videoUrl: null,
          position: 0,
          isPlaying: false,
          serverTime: Date.now(),
          action: "initial",
        };

    const settingsPayload = roomSettingsFromRecord(room.settings);

    const viewData: RoomViewData = {
      roomCode: room.roomCode,
      title: room.title,
      settings: settingsPayload,
      hostId: room.hostId,
      hostName: room.host.displayName,
      hasPassword: room.passwordHash !== null,
      isActive: room.isActive && room.status === "ACTIVE",
      memberCount,
      maxMembers: settingsPayload.maxMembers,
      createdAtLabel,
    };

    const shareUrl = buildRoomShareUrl(room.roomCode, locale);
    const socketUrl = process.env.SOCKET_URL?.trim() || null;

    return (
      <section className="container py-6 sm:py-10">
        <RoomView
          room={viewData}
          currentUser={{
            id: user.id,
            displayName: user.displayName,
            role: membership.role,
          }}
          shareUrl={shareUrl}
          socketUrl={socketUrl}
          initialVideo={initialVideo}
        />
      </section>
    );
  } catch (error) {
    if (!isDatabaseUnavailable(error)) {
      console.error("[room page] failed to load room", error);
    }
    return (
      <StateCard
        icon={<TriangleAlert className="size-7" aria-hidden="true" />}
        title={m.room.errorTitle}
        subtitle={m.room.errorSubtitle}
      >
        <RetryButton label={m.room.retry} />
        <Button asChild variant="secondary">
          <Link href={`/${locale}`}>{m.common.backHome}</Link>
        </Button>
      </StateCard>
    );
  }
}
