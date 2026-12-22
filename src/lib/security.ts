// Request security helpers: same-origin (CSRF) checks and app URL helpers.

function isLocalhostOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function firstHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first && first.length > 0 ? first : null;
}

/** Origin the client used, taking reverse-proxy headers into account. */
export function getRequestOrigin(request: Request): string {
  const requestUrl = new URL(request.url);
  const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
  if (forwardedHost) {
    const forwardedProto =
      firstHeaderValue(request.headers.get("x-forwarded-proto")) ??
      requestUrl.protocol.replace(/:$/, "");
    return `${forwardedProto}://${forwardedHost}`;
  }
  return requestUrl.origin;
}

/**
 * Returns the canonical app origin. NEXT_PUBLIC_APP_URL wins, except when it
 * points to localhost while the request came from a public host (e.g. preview).
 */
export function getAppOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";
  const requestOrigin = getRequestOrigin(request);

  if (configured.length === 0) return requestOrigin;
  if (isLocalhostOrigin(configured) && !isLocalhostOrigin(requestOrigin)) {
    return requestOrigin;
  }
  return configured;
}

/**
 * CSRF defense for mutating API routes.
 * Browsers always send the Origin header on cross-site POST requests, so we
 * require it to match the app origin or the host that served the request.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const requestUrl = new URL(request.url);
  const allowedOrigins = new Set<string>();

  allowedOrigins.add(getAppOrigin(request));
  allowedOrigins.add(getRequestOrigin(request));
  allowedOrigins.add(requestUrl.origin);

  const fetchSite = firstHeaderValue(request.headers.get("sec-fetch-site"));
  // Fetch Metadata is a reliable browser signal and survives proxies that
  // rewrite Host headers. Cross-site requests are always rejected.
  if (fetchSite === "same-origin" || fetchSite === "none") return true;
  if (fetchSite === "cross-site" || fetchSite === "same-site") return false;

  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (allowedOrigins.has(originUrl.origin)) return true;

      // Behind a TLS-terminating proxy the scheme in request.url can differ
      // from the browser origin. The host must still match exactly.
      const host = firstHeaderValue(request.headers.get("host"));
      const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
      if (host && originUrl.host === host) return true;
      if (forwardedHost && originUrl.host === forwardedHost) return true;
      return false;
    } catch {
      return false;
    }
  }

  if (origin) return false;

  // Browsers may omit Origin on some POST requests, but then send Referer.
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      if (allowedOrigins.has(refererUrl.origin)) return true;
      const host = firstHeaderValue(request.headers.get("host"));
      const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
      if (host && refererUrl.host === host) return true;
      if (forwardedHost && refererUrl.host === forwardedHost) return true;
    } catch {
      return false;
    }
  }

  // Mutating requests must carry browser metadata (Sec-Fetch-Site, Origin or Referer).
  return false;
}

export function buildRoomShareUrl(
  roomCode: string,
  locale: string,
  request?: Request,
): string {
  const origin = request
    ? getAppOrigin(request)
    : (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  return `${origin}/${locale}/room/${roomCode}`;
}
