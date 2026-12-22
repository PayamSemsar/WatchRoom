// Client-side WebRTC helpers: ICE server list from NEXT_PUBLIC_* env vars and
// clear detection of media-permission / secure-context problems.

export const DEFAULT_STUN_URL = "stun:stun.l.google.com:19302";

export type MediaErrorKey =
  | "insecure"
  | "unsupported"
  | "denied"
  | "notFound"
  | "busy"
  | "failed";

export interface IceServerEnv {
  stun?: string;
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
}

function splitUrls(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Builds the RTCIceServer list. Public env values are inlined by Next at build
 * time, so this must only be called in client code.
 */
export function buildIceServers(env: IceServerEnv): RTCIceServer[] {
  const stunUrls = splitUrls(env.stun);
  const servers: RTCIceServer[] = [
    { urls: stunUrls.length > 0 ? stunUrls : [DEFAULT_STUN_URL] },
  ];

  const turnUrls = splitUrls(env.turnUrl);
  if (turnUrls.length > 0) {
    const username = env.turnUsername?.trim() ?? "";
    const credential = env.turnCredential?.trim() ?? "";
    servers.push({
      urls: turnUrls,
      ...(username.length > 0 ? { username } : {}),
      ...(credential.length > 0 ? { credential } : {}),
    });
  }
  return servers;
}

/** ICE servers configured for this build. */
export function getIceServers(): RTCIceServer[] {
  return buildIceServers({
    stun: process.env.NEXT_PUBLIC_STUN_SERVER,
    turnUrl: process.env.NEXT_PUBLIC_TURN_URL,
    turnUsername: process.env.NEXT_PUBLIC_TURN_USERNAME,
    turnCredential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
  });
}

/** True when the browser exposes WebRTC and media capture. */
export function isMediaSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof RTCPeerConnection !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function"
  );
}

/**
 * getUserMedia only works in a secure context (HTTPS, or localhost during
 * development). On plain HTTP with a LAN IP or domain the API is missing.
 */
export function isMediaContextSecure(): boolean {
  if (typeof window === "undefined") return true;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/** Maps a getUserMedia failure to a translatable error key. */
export function mapMediaError(error: unknown): MediaErrorKey {
  if (!isMediaContextSecure()) return "insecure";
  if (!isMediaSupported()) return "unsupported";
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "notFound";
    case "NotReadableError":
    case "TrackStartError":
      return "busy";
    default:
      return "failed";
  }
}
