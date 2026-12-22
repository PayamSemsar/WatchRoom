"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type {
  CallEndedPayload,
  CallErrorPayload,
  CallMedia,
  CallStatePayload,
  ChatHistoryPayload,
  ChatMessagePayload,
  ChatSystemPayload,
  ChatTypingPayload,
  ClientToServerEvents,
  ClockSyncAckPayload,
  IceCandidatePayload,
  MemberPayload,
  RoomErrorCode,
  RoomErrorPayload,
  RoomMetaPayload,
  RoomSettingsPayload,
  ServerToClientEvents,
  VideoStatePayload,
} from "@/lib/socket-types";

export type SocketStatus = "connecting" | "connected" | "disconnected";

export interface RoomRealtimeError extends RoomErrorPayload {
  at: number;
}

export interface ChatErrorInfo {
  context: "history" | "send";
  code: RoomErrorCode;
  at: number;
}

export type ChatTimelineItem =
  | ({ type: "message" } & ChatMessagePayload)
  | ({ type: "system" } & ChatSystemPayload);

export type ChatHistoryStatus = "loading" | "ready" | "error";

export interface CallErrorInfo extends CallErrorPayload {
  at: number;
}

export type CallSignal =
  | { type: "offer"; callId: string; from: string; sdp: string }
  | { type: "answer"; callId: string; from: string; sdp: string }
  | { type: "ice"; callId: string; from: string; candidate: IceCandidatePayload };

interface UseRoomRealtimeOptions {
  socketUrl: string | null;
  roomCode: string;
  userId: string;
  initialTitle: string | null;
  initialSettings: RoomSettingsPayload;
  initialHostId: string;
  initialHostName: string;
  initialVideo: VideoStatePayload;
  initialOnline: number;
}

export interface RoomRealtime {
  status: SocketStatus;
  title: string | null;
  settings: RoomSettingsPayload;
  video: VideoStatePayload;
  hostId: string;
  hostName: string;
  isHost: boolean;
  online: number;
  roomClosed: boolean;
  /** Local clock correction in ms: serverNow ≈ Date.now() + clockOffset. */
  clockOffset: number;
  lastError: RoomRealtimeError | null;
  getServerNow: () => number;
  loadVideo: (url: string) => void;
  play: (position: number) => void;
  pause: (position: number) => void;
  seek: (position: number) => void;
  resync: () => void;
  // Chat & members
  chatItems: ChatTimelineItem[];
  historyStatus: ChatHistoryStatus;
  hasMoreHistory: boolean;
  isLoadingMore: boolean;
  members: MemberPayload[];
  membersLoaded: boolean;
  typingUsers: ChatTypingPayload[];
  unreadCount: number;
  lastChatError: ChatErrorInfo | null;
  sendMessage: (content: string) => void;
  /** Returns true when a history request was actually sent. */
  loadMoreHistory: () => boolean;
  retryHistory: () => void;
  notifyTyping: () => void;
  stopTyping: () => void;
  setChatSeen: (seen: boolean) => void;
  // Voice & video call
  call: CallStatePayload | null;
  callError: CallErrorInfo | null;
  joinCall: (media: CallMedia) => void;
  leaveCall: () => void;
  updateCall: (state: { muted: boolean; cameraOn: boolean }) => void;
  sendOffer: (to: string, sdp: string) => boolean;
  sendAnswer: (to: string, sdp: string) => boolean;
  sendIce: (to: string, candidate: IceCandidatePayload) => boolean;
  subscribeCallSignals: (handler: (signal: CallSignal) => void) => () => void;
  clearCallError: () => void;
  /** Applies a room title/settings update returned by the settings API. */
  applyRoomMeta: (meta: RoomMetaPayload) => void;
  /** Optimistically clears the pending flag after the host approves/rejects. */
  resolveMemberPending: (userId: string) => void;
}

type RoomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const CLOCK_BURST_SAMPLES = 3;
const CLOCK_BURST_SPACING_MS = 200;
const CLOCK_REFRESH_MS = 25_000;
const MAX_ACCEPTED_RTT_MS = 3_000;
const TYPING_SEND_INTERVAL_MS = 1_500;
const TYPING_STOP_DELAY_MS = 2_500;
const TYPING_EXPIRE_MS = 5_000;

function itemKey(item: ChatTimelineItem): string {
  return item.type === "message" ? `m:${item.id}` : `s:${item.id}`;
}

function sortTimeline(items: ChatTimelineItem[]): ChatTimelineItem[] {
  return [...items].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    if (a.type !== b.type) return a.type === "message" ? -1 : 1;
    return itemKey(a).localeCompare(itemKey(b));
  });
}

function mergeMessages(
  existing: ChatTimelineItem[],
  incoming: ChatMessagePayload[],
): ChatTimelineItem[] {
  const seen = new Set<string>();
  for (const item of existing) {
    if (item.type === "message") seen.add(item.id);
  }
  const added: ChatTimelineItem[] = [];
  for (const message of incoming) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    added.push({ type: "message", ...message });
  }
  if (added.length === 0) return existing;
  return sortTimeline([...existing, ...added]);
}

/**
 * Owns the authenticated Socket.IO connection for a room: clock offset
 * estimation, authoritative video state, host changes, room closure, chat and
 * live member presence.
 */
export function useRoomRealtime(options: UseRoomRealtimeOptions): RoomRealtime {
  const {
    socketUrl,
    roomCode,
    userId,
    initialTitle,
    initialSettings,
    initialHostId,
    initialHostName,
    initialVideo,
    initialOnline,
  } = options;

  const [status, setStatus] = useState<SocketStatus>(
    socketUrl ? "connecting" : "disconnected",
  );
  const [title, setTitle] = useState<string | null>(initialTitle);
  const [settings, setSettings] = useState<RoomSettingsPayload>(initialSettings);
  const [video, setVideo] = useState<VideoStatePayload>(initialVideo);
  const [hostId, setHostId] = useState<string>(initialHostId);
  const [hostName, setHostName] = useState<string>(initialHostName);
  const [online, setOnline] = useState<number>(initialOnline);
  const [roomClosed, setRoomClosed] = useState<boolean>(false);
  const [clockOffset, setClockOffset] = useState<number>(0);
  const [lastError, setLastError] = useState<RoomRealtimeError | null>(null);

  // Chat & members state
  const [chatItems, setChatItems] = useState<ChatTimelineItem[]>([]);
  const [historyStatus, setHistoryStatus] = useState<ChatHistoryStatus>(
    socketUrl ? "loading" : "error",
  );
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [members, setMembers] = useState<MemberPayload[]>([]);
  const [membersLoaded, setMembersLoaded] = useState<boolean>(false);
  const [typingUsers, setTypingUsers] = useState<ChatTypingPayload[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [lastChatError, setLastChatError] = useState<ChatErrorInfo | null>(null);
  const [call, setCall] = useState<CallStatePayload | null>(null);
  const [callError, setCallError] = useState<CallErrorInfo | null>(null);

  const socketRef = useRef<RoomSocket | null>(null);
  const offsetRef = useRef<number>(0);
  const nextCursorRef = useRef<string | null>(null);
  const pendingBeforeRef = useRef<string | null>(null);
  const loadingMoreRef = useRef<boolean>(false);
  const historyLoadedRef = useRef<boolean>(false);
  const chatSeenRef = useRef<boolean>(true);
  const typingSentRef = useRef<boolean>(false);
  const typingSentAtRef = useRef<number>(0);
  const typingStopTimerRef = useRef<number | null>(null);
  const callIdRef = useRef<string | null>(null);
  const callSignalHandlersRef = useRef<Set<(signal: CallSignal) => void>>(new Set());
  const initialTitleRef = useRef(initialTitle);
  initialTitleRef.current = initialTitle;
  const initialSettingsRef = useRef(initialSettings);
  initialSettingsRef.current = initialSettings;

  useEffect(() => {
    if (!socketUrl) {
      setStatus("disconnected");
      setHistoryStatus("error");
      return;
    }

    setStatus("connecting");
    setRoomClosed(false);
    setTitle(initialTitleRef.current);
    setSettings(initialSettingsRef.current);
    setChatItems([]);
    setHistoryStatus("loading");
    setHasMoreHistory(false);
    setIsLoadingMore(false);
    setMembers([]);
    setMembersLoaded(false);
    setTypingUsers([]);
    setUnreadCount(0);
    setLastChatError(null);
    setCall(null);
    setCallError(null);
    callIdRef.current = null;
    nextCursorRef.current = null;
    pendingBeforeRef.current = null;
    loadingMoreRef.current = false;
    historyLoadedRef.current = false;

    const socket: RoomSocket = io(socketUrl, {
      transports: ["websocket", "polling"],
      withCredentials: true,
      auth: { roomCode },
      reconnectionAttempts: 8,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 5_000,
      timeout: 8_000,
    });
    socketRef.current = socket;

    let bestRtt = Number.POSITIVE_INFINITY;
    const burstTimers: number[] = [];
    const typingTimers = new Map<string, number>();

    const clearBurstTimers = (): void => {
      while (burstTimers.length > 0) {
        const id = burstTimers.pop();
        if (id !== undefined) window.clearTimeout(id);
      }
    };

    const clearTypingTimers = (): void => {
      for (const id of typingTimers.values()) window.clearTimeout(id);
      typingTimers.clear();
    };

    // Several quick samples; the lowest round-trip time wins. The offset is
    // taken at the midpoint of the request, which removes most of the latency.
    const measureClock = (): void => {
      clearBurstTimers();
      bestRtt = Number.POSITIVE_INFINITY;
      for (let i = 0; i < CLOCK_BURST_SAMPLES; i += 1) {
        const id = window.setTimeout(() => {
          if (socket.connected) socket.emit("clock:sync", { t0: Date.now() });
        }, i * CLOCK_BURST_SPACING_MS);
        burstTimers.push(id);
      }
    };

    const handleClockAck = (payload: ClockSyncAckPayload): void => {
      const t1 = Date.now();
      const rtt = Math.max(0, t1 - payload.t0);
      if (rtt > MAX_ACCEPTED_RTT_MS) return;
      const offset = payload.serverTime - (payload.t0 + rtt / 2);
      if (rtt <= bestRtt) {
        bestRtt = rtt;
        offsetRef.current = offset;
        setClockOffset(offset);
      }
    };

    const handleConnect = (): void => {
      setStatus("connected");
      measureClock();
      socket.emit("video:resync");
    };
    const handleDisconnect = (): void => setStatus("disconnected");
    const handleConnectError = (): void => {
      setStatus("disconnected");
      if (!historyLoadedRef.current) setHistoryStatus("error");
    };

    const handleMembers = (payload: { members: MemberPayload[]; online: number }): void => {
      setMembers(payload.members);
      setMembersLoaded(true);
      setOnline(payload.online);
    };

    const handleChatMessage = (payload: ChatMessagePayload): void => {
      setChatItems((prev) => mergeMessages(prev, [payload]));
      setTypingUsers((prev) => prev.filter((entry) => entry.userId !== payload.userId));
      if (payload.userId !== userId && !chatSeenRef.current) {
        setUnreadCount((count) => count + 1);
      }
    };

    const handleChatSystem = (payload: ChatSystemPayload): void => {
      setChatItems((prev) => {
        const key = `s:${payload.id}`;
        if (prev.some((item) => item.type === "system" && `s:${item.id}` === key)) return prev;
        return sortTimeline([...prev, { type: "system", ...payload }]);
      });
    };

    const handleChatHistory = (payload: ChatHistoryPayload): void => {
      setChatItems((prev) => mergeMessages(prev, payload.messages));
      setHasMoreHistory(payload.hasMore);
      nextCursorRef.current = payload.nextCursor;
      loadingMoreRef.current = false;
      pendingBeforeRef.current = null;
      setIsLoadingMore(false);
      setHistoryStatus("ready");
      historyLoadedRef.current = true;
    };

    const handleChatTyping = (payload: ChatTypingPayload): void => {
      if (payload.userId === userId) return;
      const existing = typingTimers.get(payload.userId);
      if (existing !== undefined) {
        window.clearTimeout(existing);
        typingTimers.delete(payload.userId);
      }
      if (!payload.typing) {
        setTypingUsers((prev) => prev.filter((entry) => entry.userId !== payload.userId));
        return;
      }
      setTypingUsers((prev) => {
        const found = prev.some((entry) => entry.userId === payload.userId);
        if (found) {
          return prev.map((entry) => (entry.userId === payload.userId ? payload : entry));
        }
        return [...prev, payload];
      });
      const timer = window.setTimeout(() => {
        typingTimers.delete(payload.userId);
        setTypingUsers((prev) => prev.filter((entry) => entry.userId !== payload.userId));
      }, TYPING_EXPIRE_MS);
      typingTimers.set(payload.userId, timer);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("clock:sync:ack", handleClockAck);
    socket.on("room:state", (payload) => {
      setTitle(payload.title);
      setSettings(payload.settings);
      setHostId(payload.hostId);
      setHostName(payload.hostName);
      setOnline(payload.online);
      setVideo(payload.video);
    });
    socket.on("room:settings", (payload) => {
      setTitle(payload.title);
      setSettings(payload.settings);
    });
    socket.on("video:state", (payload) => setVideo(payload));
    socket.on("host:changed", (payload) => {
      setHostId(payload.hostId);
      setHostName(payload.hostName);
    });
    socket.on("room:closed", () => setRoomClosed(true));
    socket.on("room:presence", (payload) => setOnline(payload.online));
    socket.on("room:error", (payload) => {
      setLastError({ ...payload, at: Date.now() });
    });
    socket.on("room:members", handleMembers);
    socket.on("chat:message", handleChatMessage);
    socket.on("chat:system", handleChatSystem);
    socket.on("chat:history", handleChatHistory);
    socket.on("chat:typing", handleChatTyping);
    socket.on("chat:error", (payload) => {
      if (payload.context === "history") {
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
        if (!historyLoadedRef.current) setHistoryStatus("error");
      } else {
        setLastChatError({ context: "send", code: payload.code, at: Date.now() });
      }
    });

    const dispatchCallSignal = (signal: CallSignal): void => {
      for (const handler of callSignalHandlersRef.current) handler(signal);
    };

    socket.on("call:state", (payload) => {
      callIdRef.current = payload.callId;
      setCall(payload);
    });
    socket.on("call:ended", (payload: CallEndedPayload) => {
      if (callIdRef.current !== null && payload.callId !== callIdRef.current) return;
      callIdRef.current = null;
      setCall(null);
    });
    socket.on("call:error", (payload) => {
      setCallError({ ...payload, at: Date.now() });
    });
    socket.on("webrtc:offer", (payload) => {
      dispatchCallSignal({ type: "offer", ...payload });
    });
    socket.on("webrtc:answer", (payload) => {
      dispatchCallSignal({ type: "answer", ...payload });
    });
    socket.on("webrtc:ice", (payload) => {
      dispatchCallSignal({ type: "ice", ...payload });
    });

    const refreshTimer = window.setInterval(() => {
      if (socket.connected) measureClock();
    }, CLOCK_REFRESH_MS);

    return () => {
      window.clearInterval(refreshTimer);
      clearBurstTimers();
      clearTypingTimers();
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      typingSentRef.current = false;
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [socketUrl, roomCode, userId]);

  const getServerNow = useCallback((): number => Date.now() + offsetRef.current, []);

  const loadVideo = useCallback((url: string): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("video:load", { url });
  }, []);

  const play = useCallback((position: number): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("video:play", { position });
  }, []);

  const pause = useCallback((position: number): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("video:pause", { position });
  }, []);

  const seek = useCallback((position: number): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("video:seek", { position });
  }, []);

  const resync = useCallback((): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("video:resync");
  }, []);

  const stopTyping = useCallback((): void => {
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    const socket = socketRef.current;
    if (typingSentRef.current && socket && socket.connected) {
      socket.emit("chat:typing", { typing: false });
    }
    typingSentRef.current = false;
  }, []);

  const notifyTyping = useCallback((): void => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    const now = Date.now();
    if (!typingSentRef.current || now - typingSentAtRef.current > TYPING_SEND_INTERVAL_MS) {
      typingSentRef.current = true;
      typingSentAtRef.current = now;
      socket.emit("chat:typing", { typing: true });
    }
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
    }
    typingStopTimerRef.current = window.setTimeout(() => {
      typingStopTimerRef.current = null;
      const current = socketRef.current;
      if (typingSentRef.current && current && current.connected) {
        current.emit("chat:typing", { typing: false });
      }
      typingSentRef.current = false;
    }, TYPING_STOP_DELAY_MS);
  }, []);

  const sendMessage = useCallback(
    (content: string): void => {
      const socket = socketRef.current;
      const trimmed = content.trim();
      if (!trimmed || !socket || !socket.connected) return;
      socket.emit("chat:send", { content: trimmed });
      stopTyping();
    },
    [stopTyping],
  );

  const loadMoreHistory = useCallback((): boolean => {
    const socket = socketRef.current;
    const cursor = nextCursorRef.current;
    if (!socket || !socket.connected || !cursor) return false;
    if (loadingMoreRef.current) return false;
    loadingMoreRef.current = true;
    pendingBeforeRef.current = cursor;
    setIsLoadingMore(true);
    socket.emit("chat:history", { before: cursor });
    return true;
  }, []);

  const retryHistory = useCallback((): void => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    const pending = pendingBeforeRef.current;
    if (pending) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setIsLoadingMore(true);
      socket.emit("chat:history", { before: pending });
      return;
    }
    setHistoryStatus("loading");
    socket.emit("chat:history", { before: null });
  }, []);

  const setChatSeen = useCallback((seen: boolean): void => {
    chatSeenRef.current = seen;
    if (seen) setUnreadCount(0);
  }, []);

  const joinCall = useCallback((media: CallMedia): void => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) return;
    setCallError(null);
    socket.emit("call:join", { media });
  }, []);

  const leaveCall = useCallback((): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("call:leave");
  }, []);

  const updateCall = useCallback((state: { muted: boolean; cameraOn: boolean }): void => {
    const socket = socketRef.current;
    if (socket && socket.connected) socket.emit("call:update", state);
  }, []);

  const sendOffer = useCallback((to: string, sdp: string): boolean => {
    const socket = socketRef.current;
    const callId = callIdRef.current;
    if (!socket || !socket.connected || !callId || sdp.length === 0) return false;
    socket.emit("webrtc:offer", { callId, to, sdp });
    return true;
  }, []);

  const sendAnswer = useCallback((to: string, sdp: string): boolean => {
    const socket = socketRef.current;
    const callId = callIdRef.current;
    if (!socket || !socket.connected || !callId || sdp.length === 0) return false;
    socket.emit("webrtc:answer", { callId, to, sdp });
    return true;
  }, []);

  const sendIce = useCallback((to: string, candidate: IceCandidatePayload): boolean => {
    const socket = socketRef.current;
    const callId = callIdRef.current;
    if (!socket || !socket.connected || !callId) return false;
    socket.emit("webrtc:ice", { callId, to, candidate });
    return true;
  }, []);

  const subscribeCallSignals = useCallback(
    (handler: (signal: CallSignal) => void): (() => void) => {
      callSignalHandlersRef.current.add(handler);
      return () => {
        callSignalHandlersRef.current.delete(handler);
      };
    },
    [],
  );

  const clearCallError = useCallback((): void => {
    setCallError(null);
  }, []);

  const applyRoomMeta = useCallback((meta: RoomMetaPayload): void => {
    setTitle(meta.title);
    setSettings(meta.settings);
  }, []);

  const resolveMemberPending = useCallback((memberId: string): void => {
    setMembers((prev) =>
      prev.map((member) =>
        member.userId === memberId
          ? { ...member, pending: false, online: false }
          : member,
      ),
    );
  }, []);

  return {
    status,
    title,
    settings,
    video,
    hostId,
    hostName,
    isHost: hostId === userId,
    online,
    roomClosed,
    clockOffset,
    lastError,
    getServerNow,
    loadVideo,
    play,
    pause,
    seek,
    resync,
    chatItems,
    historyStatus,
    hasMoreHistory,
    isLoadingMore,
    members,
    membersLoaded,
    typingUsers,
    unreadCount,
    lastChatError,
    sendMessage,
    loadMoreHistory,
    retryHistory,
    notifyTyping,
    stopTyping,
    setChatSeen,
    call,
    callError,
    joinCall,
    leaveCall,
    updateCall,
    sendOffer,
    sendAnswer,
    sendIce,
    subscribeCallSignals,
    clearCallError,
    applyRoomMeta,
    resolveMemberPending,
  };
}
