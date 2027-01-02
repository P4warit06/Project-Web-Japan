# Memory Trip App — Implementation Plan

Source requirements: [`CLAUDE_HANDOFF.md`](../CLAUDE_HANDOFF.md) (read in full).
Status of repo at planning time: Next.js 16.2.10 + React 19.2 + Tailwind 4 + Prisma 7.8 scaffold, no models, no auth, default starter page.

**Goal:** a private web app for a couple to keep trip memories (trips, places, photos, notes) plus a companion chatbot, later reachable inside LINE.

**Rule from handoff:** work milestone by milestone; do **not** touch LINE or a real AI provider before Trip/Memory CRUD works. Run `npm run lint` and `npm run build` at the end of every milestone.

---

## Confirmed decisions (from you)

| Topic | Decision | Effect on plan |
|---|---|---|
| D2 `next-auth` | Drop it, use small custom session | M0.2, M2.3 as written |
| D1 photo location | You answered "OK with public/" — **ambiguous** (keep `public/`, or accept my move out of it?). Plan keeps the **secure default (outside `public/`)** | Costs almost nothing either way because storage sits behind an interface. Tell me if you really want `public/uploads/`; it is acceptable only for throw-away dev data on your own machine, never for production |
| Language | Thai **and** English | New task 2.0 (i18n); crisis-phrase list in both languages |
| Users | One couple only (2 people) | Simplifies auth/invites: see "Single-couple mode" below |
| AI + hosting | You asked for my recommendation, free tier | See "Recommended free stack" below |
| Database (phase 2) | **PostgreSQL everywhere** (chosen over SQLite-in-dev and Turso) | Replaces the SQLite plan from the handoff. One schema and one migration set for dev, tests and production. Local dev: `docker compose up -d` or a free Neon branch. SQLite-specific notes below (D3, D4) are now historical |

### Single-couple mode
Keep the `CoupleSpace` table and keep scoping every query by it (cheap, and it is a second line of defence), but:
- No public sign-up. The couple space is created by the seed/bootstrap script.
- Exactly 2 `CoupleMember` rows allowed (enforced in the service layer + test). The partner joins with one single-use, expiring invite code; after that, invites are disabled.
- Production login accepts only users already in the couple (LINE `sub` allowlist). Any other LINE account gets 403.
- Drops the multi-tenant work (invite management UI, space switcher) from M7.

### Recommended free stack (verified July–Oct 2026 sources; confirm at sign-up, free tiers change)

| Need | Recommendation | Why / caveat |
|---|---|---|
| Hosting (Next.js 16) | [Vercel Hobby](https://vercel.com/docs/plans/hobby-plan) | Free, made by the Next.js team. Restricted to **non-commercial personal use** — fine for a private couple app. Serverless: **no persistent disk**, so SQLite/local uploads cannot be used in production |
| Database | [Neon Postgres](https://neon.com/faqs/free-plan-limits-and-quotas) free plan | Per Neon FAQ (updated Oct 2026): 1 GB storage/project, 100 CU-hours/project, no overage billing. Text/metadata only, so 1 GB is plenty. Older pages still quote 0.5 GB — check the live pricing page |
| Photos | [Cloudflare R2](https://developers.cloudflare.com/r2/pricing) | 10 GB-month free storage, zero egress fees, S3-compatible (matches the `StorageProvider` interface). May ask for a payment method on sign-up — check; set a billing alert |
| Chatbot | Start with `AI_PROVIDER=mock`. Optional later: [Gemini API free tier](https://ai.google.dev/gemini-api/docs/rate-limits) | Free-tier limits and model list change often (sources disagree) — read AI Studio at that time. **Privacy warning:** one source states free-tier content may be used to improve Google products. Your chats and memories are intimate, so either keep AI on mock, or pay for a tier that excludes training use, or send only the minimum approved context. Decide at M6 |
| LINE | [LINE Official Account free plan](https://developers.line.biz/en/docs/messaging-api/pricing/) | Thailand free plan is about 300 *pushed* messages/month; **reply messages are not counted**. So design the bot to **reply only** (never push). A source reports LINE Thailand will start charging above 25,000 free replies/month from Feb 2027 — irrelevant for two people, but verify |
| Tunnel for local LINE tests | Cloudflare Tunnel (free) or ngrok free | Needed only in M7/M8 |

Cost expectation: **0 baht/month** for two people if you stay within these limits.

**Vercel upload limit:** a Vercel Function request body is capped at [4.5 MB](https://vercel.com/docs/functions/limitations), including Server Actions and Route Handlers. A raw phone photo (5–12 MB) will fail with 413. Therefore the browser **resizes/compresses each photo to ≤ ~2048 px JPEG/WebP before upload** (canvas; also removes EXIF), and the server still re-validates and re-encodes. See updated M3.

---

## 0. Findings & decisions (read first)

These are places where the handoff needs a decision or a correction. Each has a recommendation; override any of them before we start.

| # | Finding | Decision / recommendation |
|---|---|---|
| D1 | Handoff says store dev images in `public/uploads/`. Files in `public/` are served **without authentication** to anyone with the URL. That contradicts the handoff's own rule "photos are private, never public by accident". | Store files in `storage/uploads/` (outside `public/`, git-ignored) and serve them through an authenticated route handler `GET /api/media/[id]`, which checks CoupleSpace membership. Same interface later maps to S3/R2 signed URLs. |
| D2 | `package.json` already contains `next-auth@4`, but handoff wants LINE ID-token verification on the server and a local mock login first. next-auth v4 targets older Next versions; we need only a small custom flow. | Remove `next-auth`. Use the stateless-session + Data Access Layer pattern from the bundled Next docs (`node_modules/next/dist/docs/01-app/02-guides/authentication.md`) with [`jose`](https://github.com/panva/jose) for signed cookies. Auth sits behind a `getSession()` interface so mock login (M2) and LINE login (M7) are swappable. |
| D3 | Prisma 7 changed setup: the datasource `url` lives in `prisma.config.ts` (already so), and the client needs a **driver adapter**. SQLite uses `@prisma/adapter-better-sqlite3`; Postgres uses `@prisma/adapter-pg`. | `lib/db.ts` picks the adapter from `DATABASE_URL`. Keep the schema free of SQLite-only features so the M9 switch is mechanical. |
| D4 | `MemoryEntry.tags` is a list. SQLite does not support scalar lists. | Model `Tag` + implicit many-to-many (works on both SQLite and Postgres). Do not use `String[]` or a CSV string. |
| D5 | `.gitignore` has `.env*`, which also ignores `.env.example`; a root `.DS_Store` is committed. | Add `!.env.example`; `git rm --cached .DS_Store`; add root `.gitignore`. |
| D6 | Handoff lists API routes for everything. Next 16 recommends Server Actions for in-app mutations (with built-in Origin check) and Route Handlers for non-form endpoints. | Server Actions for create/update/delete of trips, places, memories, chat clear. Route Handlers only for: uploads, media streaming, chat streaming (M6), LINE auth/webhook. Both call the same `features/*` service layer. |
| D7 | Next 16 renamed `middleware` to **`proxy.ts`**, and `params`/`searchParams` are `Promise`s (must be `await`ed). `proxy.ts` is for optimistic checks only. | Use `proxy.ts` only for cheap "has session cookie?" redirects. **Real authorization lives in the DAL**, called by every page, action and route handler. |
| D8 | Photos carry EXIF (often GPS coordinates of your home). Showing/serving originals leaks location. | Re-encode every upload with [`sharp`](https://sharp.pixelplumbing.com/) (strips metadata, validates it is a real image, makes thumbnails). Validate by magic bytes, not by the client's `Content-Type`. |
| D9 | Handoff model list lacks fields needed for safety/perf. | Add: `MediaAsset.sizeBytes/uploadedById/createdAt`, unique `(coupleSpaceId,userId)` on `CoupleMember`, indexes on every foreign key + `(tripId, happenedAt)`, `ChatSession.memoryEnabled`, `AiMemory` consent fields. `Trip.coverMediaId` is nullable with `onDelete: SetNull` to avoid a circular-delete problem. |
| D10 | Handoff paths mention `/Users/pawarits/Desktop/...`. | Ignore; work from repo root `memory-trip-app/`. |

---

## 1. Architecture

```
Browser ──► Server Components / Server Actions ──► features/<x>/service ──► lib/db (Prisma)
                      │                                   ▲
                      └─► features/auth/dal (requireMember)┘   every query scoped by coupleSpaceId
Route Handlers: /api/media (upload+stream), /api/chat/*, /api/auth/line, /api/line/webhook
lib/storage: LocalStorage  ◄── interface ──►  S3Storage (M9)
lib/ai:      MockProvider  ◄── interface ──►  RealProvider (M6)
```

Principles (per your preferences — good engineering, security, performance):

- **Feature folders** (`features/trips`, `features/memories`, …) hold `schema.ts` (zod), `service.ts` (DB logic), `actions.ts` (Server Actions). Pages stay thin. See [Next project structure](https://nextjs.org/docs/app/getting-started/project-structure).
- **Single choke point for authorization:** `features/auth/dal.ts` exposes `requireSession()` and `requireMember(coupleSpaceId)`. Services take `coupleSpaceId` from the session, **never from client input**. This prevents [IDOR / broken access control](https://owasp.org/Top10/A01_2021-Broken_Access_Control/).
- **Validate all input on the server** with [zod](https://zod.dev) (client validation is UX only). Return DTOs, not raw Prisma rows.
- **Secrets** only in env, read in server-only modules (`import "server-only"`). Only `NEXT_PUBLIC_*` reaches the client.
- **Performance:** index FKs, paginate lists (cursor), `select` only needed columns, thumbnails + `next/image`, no N+1 (`include` / batched queries), cache headers on media (`private, max-age`), stream chat replies.

Reading list: [Next data security guide](https://nextjs.org/docs/app/guides/data-security) · [Authentication guide](https://nextjs.org/docs/app/guides/authentication) · [Prisma driver adapters](https://www.prisma.io/docs/orm/overview/databases/database-drivers) · [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/).

---

## 2. Data model (Prisma, target after M3; chat/AI models added in M5/M6)

```prisma
model User {
  id          String   @id @default(cuid())
  lineUserId  String?  @unique
  displayName String
  avatarUrl   String?
  createdAt   DateTime @default(now())
  memberships CoupleMember[]
  chatSessions ChatSession[]
}

model CoupleSpace {
  id        String   @id @default(cuid())
  name      String
  ownerId   String
  createdAt DateTime @default(now())
  members   CoupleMember[]
  trips     Trip[]
  media     MediaAsset[]
}

model CoupleMember {
  id            String @id @default(cuid())
  coupleSpaceId String
  userId        String
  role          String            // "owner" | "partner" (validated by zod; enum optional)
  coupleSpace   CoupleSpace @relation(fields: [coupleSpaceId], references: [id], onDelete: Cascade)
  user          User        @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([coupleSpaceId, userId])
  @@index([userId])
}

model Trip {
  id            String    @id @default(cuid())
  coupleSpaceId String
  title         String
  description   String?
  startDate     DateTime?
  endDate       DateTime?
  coverMediaId  String?
  createdAt     DateTime  @default(now())
  coupleSpace   CoupleSpace @relation(fields: [coupleSpaceId], references: [id], onDelete: Cascade)
  cover         MediaAsset? @relation("TripCover", fields: [coverMediaId], references: [id], onDelete: SetNull)
  places        Place[]
  memories      MemoryEntry[]
  media         MediaAsset[] @relation("TripMedia")
  @@index([coupleSpaceId, startDate])
}

model Place {
  id        String  @id @default(cuid())
  tripId    String
  name      String
  latitude  Float?
  longitude Float?
  address   String?
  note      String?
  trip      Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)
  @@index([tripId])
}

model MemoryEntry {
  id         String   @id @default(cuid())
  tripId     String
  title      String
  content    String
  happenedAt DateTime
  mood       String?
  trip       Trip @relation(fields: [tripId], references: [id], onDelete: Cascade)
  tags       Tag[]
  media      MediaAsset[]
  @@index([tripId, happenedAt])
}

model Tag {
  id            String @id @default(cuid())
  coupleSpaceId String
  name          String
  memories      MemoryEntry[]
  @@unique([coupleSpaceId, name])
}

model MediaAsset {
  id            String   @id @default(cuid())
  coupleSpaceId String
  tripId        String?
  memoryEntryId String?
  uploadedById  String
  storageKey    String   // path/key only; never binary in DB
  thumbnailKey  String?
  mimeType      String
  sizeBytes     Int
  width         Int?
  height        Int?
  createdAt     DateTime @default(now())
  // relations: coupleSpace, trip (TripMedia), memory, coverFor (TripCover)
  @@index([coupleSpaceId, createdAt])
  @@index([tripId])
  @@index([memoryEntryId])
}
```

Added later: `ChatSession`, `ChatMessage` (M5), `AiMemory` + `ChatSession.memoryEnabled` (M6), `AuditLog` (M9). Deleting a `MediaAsset` row must also delete its files (service-layer responsibility, tested).

---

## 3. Milestones and tasks

Each task is small enough to finish and verify on its own. **Verify** lines are the acceptance check for that task.

### M0 — Housekeeping (before M1)
- [x] **0.1** Add `!.env.example` to `.gitignore`; add root `.gitignore` with `.DS_Store`; `git rm --cached .DS_Store`. *Verify:* `git status` clean, `.env.example` is trackable.
- [x] **0.2** Remove `next-auth` (D2); add `zod`, `jose`, `server-only`, `sharp`, `@prisma/adapter-better-sqlite3`, `dotenv` (already used by prisma config). *Verify:* `npm ci && npm run build` passes.
- [x] **0.3** Add `.env.example` from handoff (placeholders only) plus `SESSION_SECRET`. *Verify:* no real secrets in git (`git grep -i secret`).

### M1 — App runs, database exists
- [x] **1.1** `npm run dev`, `npm run lint`, `npm run build` all pass on the untouched scaffold (baseline). Record warnings.
- [x] **1.2** Set `provider = "sqlite"` in `schema.prisma`; confirm `prisma.config.ts` reads `DATABASE_URL="file:./dev.db"`; git-ignore `*.db`.
- [x] **1.3** Add models `User`, `CoupleSpace`, `CoupleMember` and run `npx prisma migrate dev --name init`; commit `prisma/migrations/`.
- [x] **1.4** Create `lib/db.ts`: single `PrismaClient` with better-sqlite3 adapter, cached on `globalThis` in dev to avoid connection leaks on hot reload ([pattern](https://www.prisma.io/docs/orm/more/help-and-troubleshooting/nextjs-help)).
- [x] **1.5** Add `prisma/seed.ts` (two demo users, one couple space) + `npm run db:seed`.
- **Verify:** seed runs; `npx prisma studio` shows rows; lint + build pass.

### M2 — Couple space, auth seam, Trip/Place/Memory CRUD  *(first real feature; handoff's "first goal")*
- [x] **2.0** i18n (Thai + English): `lib/i18n/{th,en}.ts` dictionaries, locale stored in a cookie (default `th`), `getT()` helper for Server Components, language switch in `/settings`. No locale in the URL (private app; avoids route churn). Dates/numbers via `Intl.DateTimeFormat(locale)`. Fonts: add a Thai-capable font (e.g. Noto Sans Thai via `next/font/google`) because Geist has no Thai glyphs. Pattern reference: [Next i18n guide](https://nextjs.org/docs/app/guides/internationalization). *Verify:* switching language changes all visible strings; no hard-coded UI text (add a lint-style test that scans `app/` for raw JSX strings if practical).
- [x] **2.1** Test harness: add Vitest ([docs](https://vitest.dev)) with a separate SQLite test DB; script `npm test`.
- [x] **2.2** Models `Trip`, `Place`, `MemoryEntry`, `Tag` + migration.
- [x] **2.3** `features/auth`: `session.ts` (encrypt/decrypt cookie with `jose`; `HttpOnly`, `Secure` in prod, `SameSite=Lax`, 7-day expiry), `dal.ts` (`requireSession`, `requireMember`), `/login` page with a **dev-only** user picker. Guard: mock login must throw when `NODE_ENV === "production"`.
- [x] **2.4** `proxy.ts`: redirect to `/login` if no session cookie (optimistic only).
- [x] **2.5** Trip service + zod schema + Server Actions (create/update/delete) + tests, including **cross-couple access test** (user A cannot read/update/delete user B's trip → 404).
- [x] **2.6** Pages: `/trips` (list, cursor pagination), `/trips/new`, `/trips/[tripId]` (details, edit, delete with confirm).
- [x] **2.7** Place CRUD inside trip detail + `/places` overview.
- [x] **2.8** Memory CRUD inside trip + `/memories` timeline (sorted by `happenedAt`, paginated).
- [x] **2.9** Shared UI in `components/ui` (Button, Input, Card, EmptyState, ConfirmDialog); every form shows server validation errors.
- **Verify:** create → edit → delete a trip, place and memory in the browser; `npm test` green incl. authorization tests; lint + build pass.

### M3 — Photos
- [x] **3.1** `MediaAsset` model + migration; set `Trip.coverMediaId` relation.
- [x] **3.2** `lib/storage`: `StorageProvider` interface (`put/get/delete`) + `LocalStorage` writing to `storage/uploads/<coupleSpaceId>/…` with random keys (never user-supplied filenames → prevents path traversal).
- [x] **3.3a** Client-side: before upload, resize to ≤ 2048 px and re-encode as JPEG/WebP via canvas (also drops EXIF; handles HEIC where the browser can decode it). Show progress and per-file errors. This keeps each request well under Vercel's 4.5 MB body limit.
- [x] **3.3** `POST /api/media`: require member; enforce **max 4 MB** (matches the host limit) and allowlist `image/jpeg|png|webp`; sniff magic bytes; re-encode with `sharp` (strip EXIF, cap dimensions, make 480px thumbnail); save row. Never trust the client's resize — the server re-checks everything.
- [x] **3.4** `GET /api/media/[id]?size=thumb|full`: require member, stream file, `Cache-Control: private`, `X-Content-Type-Options: nosniff`.
- [x] **3.5** `DELETE` media (files + row); deleting a trip/memory deletes its files; set/replace trip cover.
- [x] **3.6** `/gallery` page (paginated grid with `next/image`, lazy loading) and photo attach UI on memories/trips.
- **Verify:** upload JPEG ok; `.exe` renamed `.jpg` rejected; 20 MB file rejected; other couple's `/api/media/<id>` returns 404; exported file has no EXIF; deleting removes the file from disk.

### M4 — Responsive UI
- [x] **4.1** Replace starter `app/page.tsx` with dashboard (latest trips, recent memories, quick-add). Route group `app/(liff)/…` per handoff layout.
- [x] **4.2** Mobile-first layout: bottom tab bar, safe-area insets, 44px touch targets. Dark mode via existing CSS variables.
- [x] **4.3** `loading.tsx`, `error.tsx`, `not-found.tsx` per segment + empty states ([Next error handling](https://nextjs.org/docs/app/getting-started/error-handling)).
- [x] **4.4** Accessibility pass (labels, focus, contrast) and a Lighthouse run on mobile profile; target Performance ≥ 90, Accessibility ≥ 95. Done on 30 December 2026 on a slowed-down line. Performance: 92 to 98 on ten pages, with 600 photos in the book 96 (Home), 97 (trip) and 92 (gallery). Accessibility: 100 on every page measured. 13 pages work with the Tab key alone. A real phone is still to be tried (9.7).
- [x] **4.5** Manually test at 360×640 and 390×844 viewports (Playwright screenshots are available in this environment).
- **Verify:** no horizontal scroll at 360px; Lighthouse targets met; lint + build pass.

### M5 — Rule-based chatbot
- [x] **5.1** `ChatSession`, `ChatMessage` models + migration (`role` ∈ user|assistant|system; `system` = the fixed safety message). One session per **person**: the partner cannot read it.
- [x] **5.2** `lib/ai/provider.ts` interface `ChatProvider { reply(messages, ctx) }` with `MockProvider` (canned replies by simple keyword rules; Thai + English). It says it is a program and never plays the partner.
- [x] **5.3** **Safety rule first:** `lib/security/crisis.ts` detects self-harm/danger phrases → the bot is skipped and a fixed message with helplines is sent. It runs before the rate limit and before any provider, still answers when saving fails, and runs again in the browser when the server cannot be reached. Numbers live in one file, `lib/security/helplines.ts`, checked 2026-12-22 with sources (Thailand 1323, 1300, 191, 1669; Japan 110, 119): **check them again once a year**. It is a word list, not a diagnosis: it will miss some messages and sometimes show up for no reason. Tests: over 110 Thai and English examples in `tests/crisis.test.ts`.
- [x] **5.4** `/chat` page + `POST /api/chat/messages`; persist both sides; banner "This is an AI, not your partner" always visible under the writing box. On phones the chat opens from Home (five tabs is the most that fits).
- [x] **5.5** "Clear chat" Server Action (hard delete) with confirmation.
- [x] **5.6** Rate limit (20 messages per minute per person) and 2,000-char message cap.
- **Verify:** crisis phrase bypasses mock persona; history persists across reload; clear removes rows; other users cannot read my session.

### M6 — Real AI provider
Guide: [`CHATBOT.md`](CHATBOT.md). Built and tested against a stand-in for the AI company; **the real one has not answered yet**, because that needs your key.
- [x] **6.1** `lib/ai/prompts.ts`: says it is an AI, never plays the partner, takes no sides, does not guess what the partner thinks, is brief and warm.
- [x] **6.2** What the AI gets: the nickname, the language, the last part of this person's chat (20 messages, about 8,000 characters) and the memories this person allowed (`features/ai-memory/core.ts`: 20 at most, 300 characters each). Never photos, places, other memories, ids or the partner's chat.
- [x] **6.3** `AiMemory`: a row means "allowed", no row means no. A switch on each memory, a list and one main switch in Settings. The choice belongs to one person; the partner does not see it.
- [x] **6.4** `AI_PROVIDER="anthropic"` with `AI_API_KEY` and `AI_MODEL`; `mock` stays the default and needs no key. The answer is streamed, 25 seconds at most with one second try, 200 messages a day per person. No text and no key in the log.
- [x] **6.5** Memories are sent as marked data, not as instructions. The bot can only write text, so the worst case is a strange answer.
- [x] **6.6** Second safety net: when the AI notices danger that the word list missed, it answers with a code and the person gets the helplines.
- **Verify:** the app works with an empty key; a memory that is not allowed never reaches the prompt; the main switch removes all of them.

### M7 — LINE sign-in with LIFF
Guide: [`LINE-SETUP.md`](LINE-SETUP.md), part 1 (what you do in the LINE Developers Console).
- [x] **7.1** `lib/line/liff.ts` and `features/auth/line-client.ts`: the login page starts LIFF and gets the ID token. No other page loads LINE's code.
- [x] **7.2** `POST /api/auth/line`: LINE's [verify endpoint](https://developers.line.biz/en/reference/line-login/#verify-id-token) checks the token, and we check issuer, channel, expiry and user ID again. An ID that the browser claims is never used.
- [x] **7.3** The only way in is an invite code: used once, short-lived, stored as a hash. The first comes from `npm run book:create`, the second from Settings. The second person is only in after the first has said "yes, that is my partner". The database refuses a third person. Signing out ends the session on every device.
- [ ] **7.4** Test inside LINE on a real phone, first through a tunnel. Only possible with your LINE account.
- **Verify:** a forged or expired token gives 401; the demo sign-in cannot exist in Production.

### M8 — LINE Official Account webhook
Guide: [`LINE-SETUP.md`](LINE-SETUP.md), part 2. Tested with signed calls and a stand-in for LINE.
- [x] **8.1** `POST /api/line/webhook`: checks `x-line-signature` over the raw body (HMAC-SHA256, constant time) before reading anything.
- [x] **8.2** Answers `200` at once and works in `after()`; each event is handled once (`webhookEventId`).
- [x] **8.3** The same chat, safety rules and limits as the page. Only the two people of the book, only one-to-one chats, only replies (never a push). "Unsend" deletes the message and its answer. A cry for help always gets the helplines, also from a stranger.
- **Verify:** unsigned call 401; a repeated event is not answered twice; no LINE secret in the browser files.

### M9 — Production readiness
- [ ] **9.0** Create free accounts (guide ready: [`DEPLOY.md`](DEPLOY.md)): Vercel (Hobby), Neon, Cloudflare (R2). Set billing alerts where offered. Add env vars in Vercel (never commit them).
- [x] **9.1** PostgreSQL (done in phase 2); migrations are run by hand (`npm run db:deploy`). Use Neon's pooled connection string for serverless.
- [x] **9.2** `R2Storage` implementing `StorageProvider`, served through the authenticated `/api/media/[id]` route. Still to do with 9.0: create the real bucket and test against it. The bucket stays **private**.
- [x] **9.3** `AuditLog`: sign-in, invites, joining, leaving, every deletion, download, requests to delete the book. Ids only, kept for one year. Clearing the chat and changing the bot's permissions are left out on purpose (`features/audit/core.ts`).
- [x] **9.4** Download everything as a ZIP; leave the book alone at any time; delete the book if both agree. Photo files are marked in the same transaction, so a failed deletion is tried again, at the latest by the daily job (`/api/cron/cleanup`, needs `CRON_SECRET`). What is stored and for how long: [`PRIVACY.md`](PRIVACY.md).
- [x] **9.5** Security headers and a Content-Security-Policy with a nonce ([Next CSP guide](https://nextjs.org/docs/app/guides/content-security-policy)), rate limits in the database, so all server instances share them, `__Host-` session cookie, `npm audit` in CI.
- [ ] **9.6** Backups and error log. Built: `npm run backup`, `backup:restore`, and errors without personal data in the log. Still to do with 9.0: make the first real backup and restore it once.
- [ ] **9.7** Load check done with 600 photos (`npm run load:check`). Still to do: test in LINE on a real phone.

## 3b. Phase 4: more to do with the book

Chosen by you on 29 December 2026: search, memory days, trip planner. A map of your places was not chosen. Nothing here needs a new company, a key or money.

What the three share (built first): the tables `PlanItem`, `PackingItem` and `BudgetItem`, "today" for the person who looks (`lib/today.ts`: the browser leaves its time zone in a cookie), the frame of the planner pages, and the new data in the download and in [`PRIVACY.md`](PRIVACY.md).

### M10 — Search and filter
- [x] **10.1** `/search`: one box for trips, places and memories, in Thai and English. Thai has no spaces between words, so it looks for the letters anywhere in a text, not for whole words.
- [x] **10.2** Filters for memories: tag and mood, alone or together with words. A tag on a memory leads to all memories with that tag.
- [x] **10.3** The way there from Home, Trips and Memories. On phones the bottom bar is full (five is the most that fits).
- **Verify:** a word in the middle of a Thai sentence is found; `%` and `_` are ordinary letters; nothing of another book; quick with 5,000 memories.

### M11 — Memory days
- [x] **11.1** Home shows memories of this day in earlier years. Nothing for today, then those of the same week. Nothing at all, then no empty box.
- [x] **11.2** Home counts the days to the next trip, and says "day 2 of 5" while you travel.
- [x] **11.3** "Add a memory" on Home goes to the trip you are on or came back from, not to one that is still to come.
- **Verify:** 29 February, New Year, a trip without an end date, Bangkok and Tokyo at 23:30; Home is as fast as before.

### M12 — Trip planner
- [x] **12.1** `/trips/[tripId]/plan`: what to do on each day, with a time and a place of the trip if you like, and ideas without a day.
- [x] **12.2** `/trips/[tripId]/packing`: one list for both, who takes what, ticking off.
- [x] **12.3** `/trips/[tripId]/budget`: planned and spent, in yen and baht, with sums for each. To add them up you type in what 100 yen cost you; the app asks no outside service.
- **Verify:** both people see the same; ticking off at the same moment loses nothing; no other book can read or change a line; amounts are whole yen and satang, so sums are exact; everything goes when the trip goes.

## 3c. Phase 5: the printed trip book

Chosen by you on 30 December 2026. Nothing here needs a new company, a key or money, and the database did not change.

### M13 — Trip book
- [x] **13.1** `/trips/[tripId]/book`: the whole trip as one book. Cover, one part for each day with its memories and photos, then places and the photos that belong to no memory. Up to 200 memories and 300 photos; the page says what did not fit.
- [x] **13.2** Everything has a tick box, the cover photo too. What you untick is not in the book.
- [x] **13.3** "Print or save as PDF" opens the [print window](https://developer.mozilla.org/en-US/docs/Web/API/Window/print) of your browser. The browser makes the pages (A4, [`@page`](https://developer.mozilla.org/en-US/docs/Web/CSS/@page)); no server and no other company gets anything.
- [x] **13.4** Before that, the browser turns each photo into a JPEG of the size its place on the paper needs. The preview only loads small photos. Chrome puts our WebP files into a PDF without compressing them: 5.6 MB for each photo. As JPEG, a book with 23 photos is 2.7 MB, and the largest one (300 photos, 154 pages) 48 MB.
- [x] **13.5** If photos do not load, it says how many, and you choose: try again, or print without them. If no print window opens (the browser inside LINE may not have one), it offers the address for Safari or Chrome.
- [ ] **13.6** Still to do by you: print from a real iPhone, from an Android phone and from inside LINE. Only Chrome was tested here. Safari and Firefox may print the address of the page at the edge; "Headers and footers" in their print window switches that off.
- **Verify:** nothing of another book; what is unticked is not in the text of the PDF; no photo is cut or torn by the end of a page; dark mode prints on white; Thai words stay whole.

## 3d. Phase 6: your photos in order, both of you, no signal

Chosen by you on 31 December 2026: photos sort by day, two sides of a memory, reading without internet. Stamps for places were not chosen. **Built on 31 December 2026**, except for the parts that need your phone (14.6, 16.7). Nothing here needs a new company, a key or money.

Order: shared base, M14, M15, M16. **M14 should be ready before you upload your real photos.** Before it, the app threw the date of a photo away on upload, and what is gone cannot be found again.

Shared base (one migration that only adds, so nothing existing changes): `MediaAsset.takenAt`, `MemoryEntry.authorId`, the table `MemorySide`. All of it also goes into the download, the backup and [`PRIVACY.md`](PRIVACY.md).

### M14 — Photos sort by day
- [x] **14.1** Before the browser shrinks a photo, it reads the time it was taken ([EXIF `DateTimeOriginal`](https://en.wikipedia.org/wiki/Exif)) and sends only that. The place where it was taken never leaves the phone. The reader is our own small file, no new package, and treats every photo as hostile: fixed limits, and a broken file means "no date", never an error.
- [x] **14.2** The server checks the time again (a real date, not in the future) and still removes everything else from the file.
- [x] **14.3** Photos without a date: the app asks "Which day?" once for all of them, with the days of the trip to tap. **This will be common on iPhones:** Safari turns photos into JPEG, and people report that the date gets lost there ([WebKit bug 207088](https://bugs.webkit.org/show_bug.cgi?id=207088)). The date of the file is no help: it can be the time of the upload ([bug 232561](https://bugs.webkit.org/show_bug.cgi?id=232561)).
- [x] **14.4** Trip page and gallery in the order things happened, with a heading for each day. In the trip book, a photo without a memory stands on its day instead of at the end.
- [x] **14.5** The day of a photo can be changed on its page.
- [ ] **14.6** To do by you, in the demo: pick 5 photos on an iPhone and 5 on an Android phone and say how many had a date.
- Not in it: the app does not guess which memory a photo belongs to.
- **Verify:** photos with and without a date, turned photos, broken and hostile files; a photo from 23:30 in Tokyo stays on its day; no position in the request, in storage or in the database; the gallery is as fast as before with 600 photos.

### M15 — Two sides of a memory
- [x] **15.1** A memory shows who wrote it. Older ones have no name, because the app did not store it.
- [x] **15.2** The other person can add their own words and a heart. Both sides stand together on the page of the memory.
- [x] **15.3** Only you can change or delete your side. If you leave the book, your side goes with you, and the page for leaving says so.
- [x] **15.4** Search finds words in both sides. In the trip book, each side has its own tick box.
- [x] **15.5** The chatbot never gets the other person's side, also not when you allow it to read the memory.
- **Verify:** nobody can change the other one's side, also not with a request made by hand; nothing of another book; two people saving at the same moment lose nothing; the message to the AI does not contain the side.

### M16 — Read without internet
- [x] **16.1** The app can go on the home screen ([web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest)), with its own icon.
- [x] **16.2** "Save on this phone" on a trip: plan, packing list, places, memories, small photos. One trip at a time, and only when you ask. No other page is ever stored.
- [x] **16.3** Without internet the app opens that trip and says when it was saved. It also does so when a page takes longer than 8 seconds, as in a train. It is for reading only: ticking off and writing need internet.
- [x] **16.4** How: a small [service worker](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) of our own keeps one plain page that needs no JavaScript. So the Content-Security-Policy stays as strict as it is.
- [x] **16.5** The copy is wiped when you sign out, leave or delete the book, when somebody else signs in, when you tap "Remove from this phone", and after 30 days. Signing out also sends [`Clear-Site-Data`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Clear-Site-Data). If you sign out on another device, this phone wipes its copy the next time it opens the app with internet. When the 7 days of a session are simply over, the copy stays, but only the same person gets to keep it.
- [x] **16.6** Where the browser cannot do it (perhaps inside LINE), there is no button, but a hint to use Safari or Chrome.
- [ ] **16.7** To do by you, **after the first deploy**: save a trip on a real phone, switch on flight mode, open it. On an iPhone, also sign in from the icon on the home screen: LINE may send you back to Safari instead.
- **The risk you accept:** the saved trip lies on the phone without a password of its own. Whoever can unlock the phone can read it. A lost phone that never goes online again keeps its copy until it is opened after the 30 days.
- **Size:** at most the 100 newest memories and 200 newest photos. With 200 photos the copy is between 3 and 10 MB. The budget is not in it. The demo does not have this part.
- **The limit:** in a normal Safari tab, such a copy is deleted after [7 days of using Safari without opening the app](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). An app on the home screen [is exempt](https://webkit.org/tracking-prevention/). So on an iPhone, put it on the home screen first, and look once before you fly that the trip opens.
- **Verify:** in flight mode the saved trip opens and nothing else does; after each way of wiping, nothing is left in the browser's storage; the page of one person never shows for the other; a new version of the app does not break an old copy.

## 3e. Phase 7: tidy up, settle up, look ahead

Chosen by you on 1 January 2027: tidy many photos, who paid what, a wish list, letters for later. **Built on 1 January 2027.** The demo has all of it except the letters. Nothing here needs a new company, a key or money.

Order: M17, M18, M19, M20. No part needs another one, so you can stop after any of them. M17 comes first, because you will need it right after your first big upload.

Each part brings its own [migration](https://www.prisma.io/docs/orm/prisma-migrate), which only adds, so nothing existing changes: none for M17; `BudgetItem.paidById`, `BudgetItem.paidForId` and the table `Payback` for M18; `Wish` and `WishHeart` for M19; `Letter` for M20. Each part is finished only when its data is also in the download, the backup, the page for leaving, and [`PRIVACY.md`](PRIVACY.md). As everywhere, the server takes the book and the person from the session and checks every id that a browser sends ([why](https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html)).

### M17 — Tidy many photos
Today a photo can join a memory only while it is uploaded, only photos without a date can get their day together, and deleting goes one by one.
- [x] **17.1** A page for the photos of one trip, `/trips/[tripId]/photos`: all of them (500 on a page) under their days, small, and loaded only when you scroll to them ([lazy loading](https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Lazy_loading)). You get there from the trip, from its gallery and from a memory. It can show only those without a memory, or only those without a date.
- [x] **17.2** Tap photos to tick them, or tick a whole day with one tap. A bar at the bottom says how many, and what you can do with them. Up to 200 in one go. A tick made before the page has fully loaded counts too.
- [x] **17.3** Put them into a memory of this trip, or take them out of one. If some of them are already in another memory, it says so first. If your partner has put one of them into another memory while you were ticking, nothing changes and the app tells you: look again, then decide. A photo without a date gets the day of the memory, as with an upload.
- [x] **17.4** Write a new memory with these photos: title and words right there, the day comes from the photos.
- [x] **17.5** Set their day together. The time a camera wrote stays, so the order within the day stays.
- [x] **17.6** Delete them, after one question that says how many. The log gets a line for each photo. Files go the same safe way as today: marked first, so that none is forgotten.
- Not in it: moving photos to another trip, a trash folder (that comes with M21).
- **Verify:** an id of another book or another trip changes nothing; two people tidying at the same moment lose nothing; a cover photo that is deleted leaves a trip without a cover, not a broken one; 500 photos stay quick on a slow phone; all of it works with a keyboard and a screen reader.

### M18 — Who paid what
- [x] **18.1** A line of the budget can say who paid (both, or one of you) and for whom it was (both, or one of you). "Both" is what every line says until you change it, so old lines owe nothing. Alone in the book, you do not see any of this, and a couple that never names anybody does not either.
- [x] **18.2** Under the sums: "Sam owes Alex ¥12,500". Only what was really spent counts. For both means half each. Yen and baht stand separately, and as one sum in baht once you have typed in your rate.
- [x] **18.3** "Paid back": an amount, its currency and who gave it. It lowers what is owed and is not counted as spent. Each one can be deleted again. The form is filled in with what is owed. If something new has been written down since you opened the page, the app asks you to look first, so that the same money is not in there twice.
- [x] **18.4** When somebody leaves the book, the names go from all lines and the paybacks are deleted. Otherwise a new partner would owe money for a trip they were not on.
- Rounding: everything is added up exactly and rounded at the end, as in the sums of today. Only half a yen is dropped and not rounded up. Otherwise ¥50.5 would be shown as ¥51, and after you have given back ¥51 your partner would seem to owe you ¥1.
- Not in it: paying (the app moves no money and knows no bank), other shares than half, a sum over several trips, because each trip has its own rate.
- **Verify:** sums checked by hand, also with odd yen, both directions and paybacks that are too high; nobody outside the book can be named as the one who paid; two people writing at once lose nothing.

### M19 — Wish list
- [x] **19.1** `/places/wishes`, next to the places of your trips: a name, and if you like an address, coordinates and a note. It uses the form for places. Up to 300 wishes.
- [x] **19.2** Each of you can put a heart on a wish. Whoever writes one down wants to go there, so their heart is on it from the start. What you both want stands on top the next time you open the page; until then no line moves, so that none jumps away under your finger.
- [x] **19.3** "Take into a trip": choose the trip, and the wish becomes a place there and leaves the list, in one step. The trip page shows the way to your wishes. The plan offers them too: choose one for a line, and it becomes a place of that trip together with the line.
- [x] **19.4** Search finds wishes too. Who wrote a wish is shown; if that person leaves, the wish stays without a name, and their heart goes.
- Not in it: suggestions from the internet, opening hours, a map. The app asks no outside service. The link to Google Maps stays what it is today: nothing is sent until you tap it.
- **Verify:** a double tap or both tapping at once makes one place, not two; nothing of another book; the saved trip and the trip book show the new place.

### M20 — Letters for later
- [x] **20.1** `/letters`, from the home page: write to your partner and choose the day it opens, from tomorrow to ten years ahead. Up to 100 letters of each of you can wait at the same time.
- [x] **20.2** Until then your partner sees only that a letter waits, and for which day. **The server does not send the words before the day**: not hidden on the page, but not in it at all. They come only once the letter has been opened with a tap, never by themselves.
- [x] **20.3** The day begins at midnight where the writer was while writing. The server's clock decides. The "today" that the other pages use comes from a [cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies) in the browser, and whoever changed it could open a letter early. The database checks it once more: an opening before that moment is refused ([CHECK](https://www.postgresql.org/docs/current/ddl-constraints.html)).
- [x] **20.4** Until it is opened, the letter belongs to the one who wrote it, who can read, change or take it back. Once opened, it belongs to the one who got it: nobody can change it, and only they can delete it.
- [x] **20.5** On the day, the home page says "A letter for you". Before it, one line says that a letter waits. No message on your phone: that needs the LINE bot, and could come later.
- [x] **20.6** Leaving the book: your letters that are not opened yet are deleted and never arrive. Opened ones stay with the one who got them, without your name. Those you got and opened go with you. A letter to somebody who has left never opens for a new partner; only its writer can still read and delete it.
- [x] **20.7** If a letter sounds like a danger to somebody's life, the writer sees the helplines at once, as in the chat. The letter is kept, and nobody else is told. Once the letter is opened they are gone, because then somebody does know.
- It stays out of the search, the chatbot, the log, the trip book, the saved trip and your partner's download. Your own download has the letters you wrote and those you have opened.
- Not in it: photos in a letter, and the demo does not have this part (there is no second person to open it).
- **The limit:** whoever runs the app can read the letters in the database, as with everything else. The page for writing says so.
- **Verify:** before the day, the words are in no answer of the server to the partner, not with a changed clock, cookie or address, and not in any of the places above; time zones on both sides of midnight; taking back and opening at the same moment; each way of leaving.

## 3f. Phase 8: undo a mistake, tickets at hand, the best photos, a look back

Chosen by you on 2 January 2027: a bin for 30 days, bookings and tickets, favourite photos, our year. Not built yet. Nothing here needs a new company, a key or money. The demo gets all of it, except the pictures of tickets (see M22).

Order: M21, M22, M23, M24. No part needs another one, so you can stop after any of them. The bin comes first: from then on a mistake can be undone, and what the later parts add is packed with it from the start. The hearts come before the year, because the yearbook chooses its photos by them.

Each part brings its own [migration](https://www.prisma.io/docs/orm/prisma-migrate), which only adds, so nothing existing changes: `BinEntry` and `BinPhoto` for M21; `Booking`, `Ticket` and `BinTicket` for M22; `PhotoHeart` for M23; none for M24. Each part is finished only when its data is also in the download, the backup, the bin, the page for leaving, and [`PRIVACY.md`](PRIVACY.md). Only what lies in the bin stays out of the download. As everywhere, the server takes the book and the person from the session and checks every id that a browser sends ([why](https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html)).

### M21 — Bin for 30 days
Today a wrong "yes" deletes a trip with all its photos, for both of you and for ever. A backup could help, but it brings back the whole book as it was, not one trip.
- [x] **21.1** Deleting a trip, a memory, a photo or many photos puts them into the bin. The question before it says so, instead of "This cannot be undone". Right after it, the page offers "Bring back".
- [x] **21.2** `/bin`, from the settings and from that message: what is in it, with small pictures and the days that are left. "Bring back", "Delete for good" and "Empty the bin". Both of you see the same bin and can do all of this. What was deleted together comes back together.
- [x] **21.3** What comes back is the same as before: places, plan, packing list, budget, memories with the words and hearts of both, tags, the cover, and the same addresses, so old links work again. Only what the chatbot may use has to be allowed again. If the trip of a photo or a memory is in the bin too, the trip has to come back first, and the app says so.
- [x] **21.4** How: what you delete leaves the tables of the book and is packed into one entry ([JSON](https://developer.mozilla.org/en-US/docs/Glossary/JSON)). So no page, search, download or chatbot can show it by mistake. The other way, a mark "deleted" on every row, would need a filter in some 75 places of the code, and one forgotten filter would show a deleted photo. **Tried before writing this down:** a trip with plan, packing list and budget, one with 60 photos, and one with 2,060 photos and 303 memories came back exactly the same. The largest took 0.7 seconds.
- [x] **21.5** After 30 days it is gone for good. The server's clock counts: an entry that is too old is never shown, and the daily run deletes it with its files. "Delete for good" does the same at once. Files go the same safe way as today: marked first, so that none is forgotten.
- [x] **21.6** Leaving the book: the bin stays with your partner for the rest of its days, but without your name, without your own side of the memories and, if you tick that box, without your photos. If the whole book is deleted, the bin goes with it at once.
- [x] **21.7** The bin names nobody: it does not say who deleted something. The log knows, and on purpose no page shows it.
- [x] **21.8** A test asks the database itself which tables hang on a trip, a memory or a photo ([foreign keys](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK)), and fails if one of them is not packed. So a later part cannot be forgotten.
- **A promise changes:** `PRIVACY.md` says today "Deleted means deleted. There is no trash folder." From then on it is: 30 days in the bin, or gone at once if one of you says so there. Until then, photos in the bin take up room in the storage.
- Not in it: places, wishes, and lines of the plan, the packing list and the budget. They are quick to write again and are deleted at once, as today. So are letters and the chat, and that is on purpose: they belong to one person, and nobody should find them in a bin.
- **Verify:** what is in the bin is in no page, count, search, download, saved trip, trip book or answer of the chatbot, and the normal address of a photo says "not found"; an id of another book brings back and deletes nothing; bringing back and deleting for good at the same moment: one of them wins, and no file is lost or left over; a photo that is still being uploaded while the trip is deleted; the backup has the photos of the bin; each way of leaving.

### M22 — Bookings and tickets
- [x] **22.1** `/trips/[tripId]/bookings`, a fourth page next to the days, the packing list and the budget: flights, trains and buses, hotels, entrance tickets, and others. A name and the day, and if you like the times, the end, a booking number, an address and a note. Up to 50 for each trip.
- [x] **22.2** They stand in the plan on their day, by the clock, among your own lines. A hotel stands there twice: on the day you check in and on the day you check out. You write everything down once. Times are those on the ticket, as the clock shows there.
- [x] **22.3** If you move the dates of a trip, the plan moves along, but the bookings do not: a flight stays on its day. Those outside the trip then stand above the days, so that you notice.
- [x] **22.4** Up to 3 pictures of the ticket for each booking: a screenshot or a photo. They are no photos of the trip: not in the gallery, not in the trip book, not in the numbers. One tap shows a picture large and on white, for the scanner. Each time, its address asks for your sign-in, and the browser keeps no copy.
- [x] **22.5** They are in the saved trip, so they open without internet. When you save a trip, you choose whether bookings and tickets go along. The pictures are saved in the large size, 12 MB of them at most; what finds no room is named in the copy. **Tried before writing this down:** codes as on train tickets and boarding passes ([QR](https://en.wikipedia.org/wiki/QR_code), [Aztec](https://en.wikipedia.org/wiki/Aztec_Code), [PDF417](https://en.wikipedia.org/wiki/PDF417)), as a screenshot and as a photo of paper. A barcode reader could read all 8 from the large picture, but only 5 of 8 from the small one that the saved trip uses for photos.
- [x] **22.6** No PDF files. The server makes a new picture out of every upload, so that nothing hidden comes along ([why](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)), and it cannot do that with a PDF. Take a screenshot of the ticket instead: the form says so.
- [x] **22.7** A deleted booking goes into the bin, together with its pictures.
- [ ] **22.8** To do by you, **after the first deploy**: save a trip with a ticket, switch on flight mode, open it, and let another phone scan the code from your screen. Keep the real ticket or the app of the airline as well: this is a second copy, not the only one.
- **The risk you accept:** with a booking number and a last name, a stranger may see, change or cancel a flight ([how](https://www.techlicious.com/blog/boarding-pass-barcode-qr-code-reveals-personal-data)). The book is private, but the saved trip lies on the phone without a password of its own. So the form says: no passport and no card numbers. And after the trip, take it off the phone.
- It stays out of the search, the chatbot, the log and the trip book. The download has the bookings and the pictures. The demo has bookings without pictures, so that nobody puts a real ticket into a public page.
- Not in it: reading a booking from an e-mail or from a picture, reminders, gates and delays. That needs other companies.
- **Verify:** a ticket of another book is "not found"; saved without bookings, the copy holds no number and no picture of them; a file that is no picture is refused; the codes can still be read after the upload; flights over midnight, a hotel over the end of a trip; two people writing at once lose nothing.

### M23 — Favourite photos
- [x] **23.1** Each of you can put a heart on a photo: on its page, or on many at once while you tidy them. You see each other's hearts, as on the wish list.
- [x] **23.2** The gallery, of everything or of one trip, can show all photos, those with your heart, or those you both love.
- [x] **23.3** The trip book asks the same: all photos, those with a heart, or those you both love. Its limit of 300 then counts only these, so the best of a trip with 500 photos fit into it.
- [x] **23.4** Hearts come back from the bin with their photo. They leave the book with the one who gave them. The download says who loves which photo.
- It stays out of the chatbot and the log.
- Not in it: marks from 1 to 5, and a program that looks at your photos and picks "the best".
- **Verify:** nobody can give or take a heart for the other one; the same tap twice is one heart; turning the pages of a filtered gallery leaves nothing out; 5,000 photos stay quick; all of it works with a keyboard and a screen reader.

### M24 — Our year
- [x] **24.1** `/years/2026`, from the page with your trips: the trips, the days away, the memories and the photos of that year, month by month. Each day counts for its own year, so a trip over New Year is in both, with its own days. A day in two trips counts once.
- [x] **24.2** Only years with something in them are offered. Photos without a date belong to no year, because the app does not guess. The page says how many there are and leads to where you can give them a day.
- [x] **24.3** `/years/2026/book`: the year as a book to print, trip after trip, in the same way as the trip book: tick boxes, "Print or save as PDF", and the choice by hearts. Up to 200 memories and 300 photos. If there are more, those with a heart come first, and the page says what did not fit.
- [x] **24.4** From 26 December to 31 January, one line on the home page leads there: "Your 2026".
- [x] **24.5** The page does not compare the two of you: no "one wrote 40, the other 12", and no counting of moods.
- Not in it: sharing it with somebody else, music, video.
- **Verify:** numbers checked by hand, with a trip over New Year, two trips at the same time, a trip without dates, and 29 February; nothing of another book; the largest yearbook prints, and no photo is cut or torn by the end of a page.

---

## 4. Definition of Done (MVP = M1–M5)

Mirrors the handoff checklist, with how each is proven:

| Handoff item | Proof |
|---|---|
| Runs locally from one folder | fresh clone → `npm ci && npx prisma migrate dev && npm run db:seed && npm run dev` |
| Create/edit trips; places; memories | M2 browser check + service tests |
| Upload and show photos; timeline + gallery | M3/M4 checks |
| Chat room with history; mock bot, no API key | M5 checks, `AI_PROVIDER=mock` |
| CoupleSpace-level authorization | cross-couple tests on every service + media route |
| Delete buttons for main data | tests assert DB rows **and** files removed |
| `npm run lint` and `npm run build` pass | CI-style run at end of each milestone |

## 5. Risks

| Risk | Mitigation |
|---|---|
| Next 16 / Prisma 7 behave differently from training data | Read bundled docs (`node_modules/next/dist/docs`) before each new Next API; pin versions; verify with small spikes |
| Photo/privacy leak | D1, D8, authorized media route, tests |
| SQLite → Postgres drift | D3/D4, no SQLite-only features, Postgres CI in M9 |
| LINE needs public HTTPS and external console steps | Isolate M7/M8; tunnel setup in `docs/LINE-SETUP.md` |
| Chatbot emotional harm / impersonation | M5.3 crisis rule, permanent AI banner, memory consent controls |
| Scope creep | Strict milestone gates; MVP = M1–M5 |

## 6. Open items

Only you can do these, because they need your accounts, your money or your phone:

1. Accounts at Vercel, Neon and Cloudflare (9.0), then a first backup and a test restore (9.6).
2. A LINE Login channel (part 1 of `LINE-SETUP.md`), and a Messaging API channel if you want the bot (part 2). Both under the **same provider**.
3. The sign-in and the whole app inside LINE on a real phone (7.4, 9.7). With phase 6 also: photo dates from an iPhone and an Android phone (14.6), and the saved trip in flight mode (16.7).
4. The simple bot or a real AI. A real one costs money and sends messages to a company: read `CHATBOT.md` first.
