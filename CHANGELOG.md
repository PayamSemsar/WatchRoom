# Changelog

All notable changes to WatchRoom are listed in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/).

## [0.1.0] — 2026-12-19

### Added
- **Rooms**: private watch rooms with 8-character codes, optional password, guest sessions with HttpOnly cookie (only the SHA-256 hash of the token is stored).
- **Synced player**: authoritative playback state on the server, clock offset correction, play/pause/seek sync, custom HTML5 player with fullscreen, volume, playback rate.
- **Realtime**: Socket.IO server with authenticated handshake, live presence, host transfer and room-closed notices.
- **Chat**: stored messages, paginated history, typing indicator, system notices, unread counter, 1000-character limit.
- **Calls**: mesh voice/video calls with WebRTC signaling (offer/answer/ICE), configurable participant limit, microphone/camera toggles.
- **Room settings (host only)**: room name, synced playback control (host only or all members; loading a video URL is always host-only), allow chat, allow mic, allow camera, host approval for new guests, max online members (2–20). All limits are enforced on the server.
- **Join approval**: guests wait in `PENDING` state until the host approves or rejects them.
- **Bilingual UI**: Persian (RTL) and English (LTR), local fonts, language switcher, skip link, ARIA labels, visible focus ring.
- **SEO**: metadata, canonical, hreflang (`fa`, `en`, `x-default`), Open Graph, Twitter card, static OG image, JSON-LD, `sitemap.xml`, `robots.txt` with private routes blocked, localized 404 and error pages.
- **Security**: same-origin (CSRF) check on every mutating API route, Zod validation on client and server, Prisma parameterized queries, text sanitization (strips angle brackets and bidi overrides), CSP and security headers (HSTS only in production), in-memory rate limits for HTTP and socket events, socket handlers re-check room/membership/settings from the database on every event.
- **Database**: Prisma schema with MySQL/MariaDB provider and official migrations under `prisma/migrations/`.
- **Docs**: README, `docs/ARCHITECTURE-SECURITY.md`, `docs/DEPLOY-SHARED-HOSTING.md`, CONTRIBUTING, CHANGELOG, LICENSE, `.env.example`.

### Fixed (final audit)
- Room lifecycle watcher treated private user channels (`room:CODE:user:ID`) as room codes; it now only matches public room channels.
- A closed room sent the `room:closed` event every second; the close notice is now sent once.
- A settings change right after a member connected could be missed by the watcher.
- Host approval could exceed the room's online member limit; approval now returns `room_full`.
- Wrong room passwords created unused guest `User` rows; the password is checked before a guest is created.
- Rate-limit entries for disconnected sockets were kept in memory; they are now cleared on disconnect, and expired entries are pruned by their own expiry time.
- Removed a redundant index on `users.sessionHash` (`UNIQUE` already indexes it).
- `tsx` moved to runtime dependencies so `npm run socket` works with production-only installs.
- Added graceful shutdown (`SIGTERM`/`SIGINT`) to the Socket.IO server and a non-overlapping watcher timer.

### Known limitations
- Realtime state (rate limits, presence, call state, watcher snapshots) lives in one Node process; running several socket instances needs a shared store (for example Redis) which is out of the current stack.
- No OAuth login yet; all users are guests.
- Video URLs must be direct `http(s)` media URLs (no DRM or platform-specific embeds).
- Calls are mesh and need STUN/TURN for restrictive networks.
