# Contributing to WatchRoom

## Setup

```bash
npm ci
cp .env.example .env
npx prisma migrate deploy      # or: npx prisma db push for a quick local database
npm run dev                    # web app on http://localhost:3000
npm run socket                 # Socket.IO server on SOCKET_PORT (default 3001)
```

Node.js 20 or newer and MySQL 8 / MariaDB 11 are required.

## Before you open a change

1. Keep the current stack: Next.js 15, Prisma 6, MySQL/MariaDB, Socket.IO, Zod, React Hook Form. Do not add Docker, Redis, microservices or new libraries without a clear need.
2. Run the checks:

```bash
npx tsc --noEmit
npm run build
```

3. If you change `prisma/schema.prisma`, add a migration:

```bash
npx prisma migrate dev --name describe_your_change
```

Commit the generated folder under `prisma/migrations/` together with the schema change.

## Code rules

- TypeScript strict mode; no `any`.
- Validate every input with Zod on the server. Client validation is extra, never trusted.
- Every mutating API route must call `isSameOriginRequest(request)` and a rate limit.
- Socket handlers must call `verifyMember` / `verifyVideoControl` (or read the room from the database) on every event. Never trust IDs or roles sent by the client.
- User text is stored through the sanitizers in `src/lib/sanitize.ts` and rendered as text (React escaping). Do not add `dangerouslySetInnerHTML` for user data.
- Error responses use the fixed codes in `src/lib/api-types.ts`; log details on the server only.
- Every user-facing string must exist in both `messages/fa.json` and `messages/en.json`.
- Never commit `.env`, secrets, tokens or database dumps.

## Security reports

Do not open a public issue for a security problem. Report it privately to the project maintainer.
