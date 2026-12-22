"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CallSignal, RoomRealtime } from "@/hooks/use-room-realtime";
import type {
  CallMedia,
  CallStatePayload,
  IceCandidatePayload,
} from "@/lib/socket-types";
import {
  getIceServers,
  isMediaContextSecure,
  isMediaSupported,
  mapMediaError,
  type MediaErrorKey,
} from "@/lib/webrtc-config";

export type CallLocalError =
  | MediaErrorKey
  | "offline"
  | "joinFailed"
  | "connectionLost";

export interface RoomCall {
  call: CallStatePayload | null;
  inCall: boolean;
  joining: boolean;
  media: CallMedia | null;
  localStream: MediaStream | null;
  muted: boolean;
  cameraOn: boolean;
  remoteStreams: Record<string, MediaStream>;
  peerStates: Record<string, RTCPeerConnectionState>;
  localError: CallLocalError | null;
  startCall: (media: CallMedia) => void;
  leaveCall: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  dismissError: () => void;
}

interface PeerRecord {
  pc: RTCPeerConnection;
  callId: string;
  pendingCandidates: IceCandidatePayload[];
  initiator: boolean;
}

const JOIN_TIMEOUT_MS = 8_000;

function toIcePayload(candidate: RTCIceCandidate): IceCandidatePayload {
  const json = candidate.toJSON();
  return {
    candidate: json.candidate ?? "",
    sdpMid: json.sdpMid ?? null,
    sdpMLineIndex: json.sdpMLineIndex ?? null,
    usernameFragment: json.usernameFragment ?? null,
  };
}

/**
 * Mesh WebRTC call for a room. Signaling goes through the authenticated
 * Socket.IO connection; media flows peer-to-peer between the participants.
 */
export function useRoomCall(rt: RoomRealtime, userId: string): RoomCall {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [media, setMedia] = useState<CallMedia | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [joining, setJoining] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerStates, setPeerStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [localError, setLocalError] = useState<CallLocalError | null>(null);

  const rtRef = useRef(rt);
  rtRef.current = rt;
  const callRef = useRef<CallStatePayload | null>(rt.call);
  callRef.current = rt.call;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const localStreamRef = useRef<MediaStream | null>(null);
  const mediaRef = useRef<CallMedia | null>(null);
  const mutedRef = useRef(false);
  const cameraOnRef = useRef(false);
  const joiningRef = useRef(false);
  const wasInCallRef = useRef(false);
  const peersRef = useRef<Map<string, PeerRecord>>(new Map());

  const selfParticipant =
    rt.call?.participants.find((participant) => participant.userId === userId) ?? null;
  const inCall = selfParticipant !== null;

  const stopLocalTracks = useCallback((): void => {
    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    localStreamRef.current = null;
    setLocalStream(null);
  }, []);

  const closeAllPeers = useCallback((): void => {
    for (const record of peersRef.current.values()) {
      try {
        record.pc.onicecandidate = null;
        record.pc.ontrack = null;
        record.pc.onconnectionstatechange = null;
        record.pc.close();
      } catch {
        // The connection may already be closed.
      }
    }
    peersRef.current.clear();
    setRemoteStreams({});
    setPeerStates({});
  }, []);

  const setPeerFailed = useCallback((peerId: string): void => {
    setPeerStates((prev) => ({ ...prev, [peerId]: "failed" }));
  }, []);

  const createPeer = useCallback(
    (
      peerId: string,
      callId: string,
      stream: MediaStream,
      initiator: boolean,
    ): PeerRecord => {
      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      const record: PeerRecord = { pc, callId, pendingCandidates: [], initiator };
      peersRef.current.set(peerId, record);

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        rtRef.current.sendIce(peerId, toIcePayload(event.candidate));
      };

      pc.ontrack = (event) => {
        const remoteId = peerId;
        setRemoteStreams((prev) => {
          const existing = prev[remoteId];
          const streamFromEvent = event.streams[0];
          if (streamFromEvent) {
            if (existing === streamFromEvent) return prev;
            return { ...prev, [remoteId]: streamFromEvent };
          }
          const target = existing ?? new MediaStream();
          if (!target.getTracks().includes(event.track)) target.addTrack(event.track);
          if (existing === target) return prev;
          return { ...prev, [remoteId]: target };
        });
      };

      pc.onconnectionstatechange = () => {
        setPeerStates((prev) => ({ ...prev, [peerId]: pc.connectionState }));
      };

      return record;
    },
    [],
  );

  const makeOffer = useCallback(async (peerId: string): Promise<void> => {
    const record = peersRef.current.get(peerId);
    if (!record) return;
    try {
      const offer = await record.pc.createOffer();
      if (record.pc.signalingState !== "stable") return;
      await record.pc.setLocalDescription(offer);
      rtRef.current.sendOffer(peerId, offer.sdp ?? "");
    } catch (error) {
      console.warn("[call] could not create offer", error);
      setPeerFailed(peerId);
    }
  }, [setPeerFailed]);

  const handleSignal = useCallback(
    async (signal: CallSignal): Promise<void> => {
      const currentCall = callRef.current;
      if (!currentCall || currentCall.callId !== signal.callId) return;
      const stream = localStreamRef.current;
      if (!stream) return;

      let record = peersRef.current.get(signal.from);
      if (signal.type === "offer") {
        if (!record) {
          record = createPeer(signal.from, signal.callId, stream, false);
        }
        try {
          await record.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
          const queued = record.pendingCandidates.splice(0);
          for (const candidate of queued) {
            await record.pc.addIceCandidate(candidate).catch(() => undefined);
          }
          const answer = await record.pc.createAnswer();
          await record.pc.setLocalDescription(answer);
          rtRef.current.sendAnswer(signal.from, answer.sdp ?? "");
        } catch (error) {
          console.warn("[call] could not handle offer", error);
          setPeerFailed(signal.from);
        }
        return;
      }

      if (signal.type === "answer") {
        if (!record) return;
        try {
          if (record.pc.signalingState !== "have-local-offer") return;
          await record.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
          const queued = record.pendingCandidates.splice(0);
          for (const candidate of queued) {
            await record.pc.addIceCandidate(candidate).catch(() => undefined);
          }
        } catch (error) {
          console.warn("[call] could not handle answer", error);
          setPeerFailed(signal.from);
        }
        return;
      }

      // ICE candidate
      if (!record) {
        record = createPeer(signal.from, signal.callId, stream, false);
      }
      if (record.pc.remoteDescription) {
        try {
          await record.pc.addIceCandidate(signal.candidate);
        } catch (error) {
          console.warn("[call] could not add ICE candidate", error);
        }
      } else {
        record.pendingCandidates.push(signal.candidate);
      }
    },
    [createPeer, setPeerFailed],
  );

  // Incoming signaling (offer, answer, ICE) from the socket connection.
  useEffect(() => {
    const unsubscribe = rt.subscribeCallSignals((signal) => {
      void handleSignal(signal);
    });
    return unsubscribe;
  }, [rt.subscribeCallSignals, handleSignal]);

  // Create a peer connection for every other call participant. The member who
  // joined later is the initiator and sends the offer (avoids glare).
  useEffect(() => {
    const call = rt.call;
    const stream = localStream;
    if (!call || !stream) return;
    const self = call.participants.find((participant) => participant.userId === userId);
    if (!self) return;

    for (const [peerId, record] of [...peersRef.current.entries()]) {
      const stillInCall =
        peerId !== userId && call.participants.some((p) => p.userId === peerId);
      if (!stillInCall || record.callId !== call.callId) {
        try {
          record.pc.close();
        } catch {
          // Already closed.
        }
        peersRef.current.delete(peerId);
        setRemoteStreams((prev) => {
          if (!(peerId in prev)) return prev;
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        setPeerStates((prev) => {
          if (!(peerId in prev)) return prev;
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      }
    }

    for (const participant of call.participants) {
      if (participant.userId === userId) continue;
      if (peersRef.current.has(participant.userId)) continue;
      const shouldInitiate =
        participant.joinedAt < self.joinedAt ||
        (participant.joinedAt === self.joinedAt && participant.userId < userId);
      createPeer(participant.userId, call.callId, stream, shouldInitiate);
      if (shouldInitiate) void makeOffer(participant.userId);
    }
  }, [rt.call, localStream, userId, createPeer, makeOffer]);

  const releaseLocalCall = useCallback((): void => {
    wasInCallRef.current = false;
    joiningRef.current = false;
    setJoining(false);
    stopLocalTracks();
    closeAllPeers();
    mediaRef.current = null;
    setMedia(null);
  }, [stopLocalTracks, closeAllPeers]);

  // Call ended (last participant left, room closed) or we were removed.
  useEffect(() => {
    if (inCall) {
      wasInCallRef.current = true;
      joiningRef.current = false;
      setJoining(false);
      return;
    }
    if (wasInCallRef.current) {
      releaseLocalCall();
      mutedRef.current = false;
      cameraOnRef.current = false;
      setMuted(false);
      setCameraOn(false);
    }
  }, [inCall, releaseLocalCall]);

  // Server rejected our join (for example call_full or room_closed).
  useEffect(() => {
    const error = rt.callError;
    if (!error || error.context !== "join") return;
    if (localStreamRef.current || joiningRef.current) {
      releaseLocalCall();
    }
  }, [rt.callError, releaseLocalCall]);

  // Socket connection lost while in a call: end the call cleanly.
  useEffect(() => {
    if (rt.status === "connected") return;
    const active =
      localStreamRef.current !== null || wasInCallRef.current || joiningRef.current;
    if (!active) return;
    releaseLocalCall();
    mutedRef.current = false;
    cameraOnRef.current = false;
    setMuted(false);
    setCameraOn(false);
    setLocalError("connectionLost");
  }, [rt.status, releaseLocalCall]);

  // Do not wait forever if the server never confirms the join.
  useEffect(() => {
    if (!joining) return;
    const timer = window.setTimeout(() => {
      if (!wasInCallRef.current && joiningRef.current) {
        releaseLocalCall();
        setLocalError("joinFailed");
        rtRef.current.leaveCall();
      }
    }, JOIN_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [joining, releaseLocalCall]);

  // Keep the local mute/camera state (and tracks) in sync with server truth.
  useEffect(() => {
    if (!selfParticipant) return;
    mutedRef.current = selfParticipant.muted;
    setMuted(selfParticipant.muted);
    for (const track of localStreamRef.current?.getAudioTracks() ?? []) {
      track.enabled = !selfParticipant.muted;
    }
    if (mediaRef.current === "video") {
      cameraOnRef.current = selfParticipant.cameraOn;
      setCameraOn(selfParticipant.cameraOn);
      for (const track of localStreamRef.current?.getVideoTracks() ?? []) {
        track.enabled = selfParticipant.cameraOn;
      }
    }
  }, [selfParticipant?.muted, selfParticipant?.cameraOn, selfParticipant]);

  // Release camera/microphone and close connections on unmount.
  useEffect(() => {
    const peers = peersRef.current;
    return () => {
      joiningRef.current = false;
      wasInCallRef.current = false;
      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
      }
      localStreamRef.current = null;
      for (const record of peers.values()) {
        try {
          record.pc.close();
        } catch {
          // Already closed.
        }
      }
      peers.clear();
    };
  }, []);

  const startCall = useCallback(
    async (requested: CallMedia): Promise<void> => {
      if (joiningRef.current) return;
      setLocalError(null);
      rtRef.current.clearCallError();

      if (!isMediaContextSecure()) {
        setLocalError("insecure");
        return;
      }
      if (!isMediaSupported()) {
        setLocalError("unsupported");
        return;
      }
      if (rtRef.current.status !== "connected") {
        setLocalError("offline");
        return;
      }
      const activeCall = rtRef.current.call;
      if (
        activeCall &&
        activeCall.participants.some((p) => p.userId === userIdRef.current)
      ) {
        return;
      }

      joiningRef.current = true;
      setJoining(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video:
            requested === "video"
              ? { width: { ideal: 1280 }, height: { ideal: 720 } }
              : false,
        });

        // The user gave up or the connection dropped while the prompt was open.
        if (!joiningRef.current || rtRef.current.status !== "connected") {
          for (const track of stream.getTracks()) track.stop();
          joiningRef.current = false;
          setJoining(false);
          return;
        }

        localStreamRef.current = stream;
        setLocalStream(stream);
        mediaRef.current = requested;
        setMedia(requested);
        mutedRef.current = false;
        cameraOnRef.current = requested === "video";
        setMuted(false);
        setCameraOn(requested === "video");
        wasInCallRef.current = false;
        rtRef.current.joinCall(requested);
      } catch (error) {
        joiningRef.current = false;
        setJoining(false);
        setLocalError(mapMediaError(error));
      }
    },
    [],
  );

  const leaveCall = useCallback((): void => {
    releaseLocalCall();
    mutedRef.current = false;
    cameraOnRef.current = false;
    setMuted(false);
    setCameraOn(false);
    rtRef.current.leaveCall();
  }, [releaseLocalCall]);

  const toggleMute = useCallback((): void => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !mutedRef.current;
    mutedRef.current = next;
    for (const track of stream.getAudioTracks()) track.enabled = !next;
    setMuted(next);
    rtRef.current.updateCall({ muted: next, cameraOn: cameraOnRef.current });
  }, []);

  const toggleCamera = useCallback((): void => {
    const stream = localStreamRef.current;
    if (!stream || mediaRef.current !== "video") return;
    const next = !cameraOnRef.current;
    cameraOnRef.current = next;
    for (const track of stream.getVideoTracks()) track.enabled = next;
    setCameraOn(next);
    rtRef.current.updateCall({ muted: mutedRef.current, cameraOn: next });
  }, []);

  const dismissError = useCallback((): void => {
    setLocalError(null);
    rtRef.current.clearCallError();
  }, []);

  return {
    call: rt.call,
    inCall,
    joining,
    media,
    localStream,
    muted,
    cameraOn,
    remoteStreams,
    peerStates,
    localError,
    startCall: (requested: CallMedia) => {
      void startCall(requested);
    },
    leaveCall,
    toggleMute,
    toggleCamera,
    dismissError,
  };
}
