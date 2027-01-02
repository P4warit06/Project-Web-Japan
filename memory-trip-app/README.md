# Memory Trip

A private web app for one couple to keep trip memories: trips, places, written memories and photos. It finds them again (search, "this day last year", your year month by month, the photos you both love), keeps letters from one to the other until the day they are for, and helps with the next trip (a wish list for both, a plan for each day, bookings with their tickets, a packing list, a budget in yen and baht that knows who owes whom), and it makes a book of a trip or of a whole year, to print or to save as a PDF. A trip can be saved on the phone, to read it without internet. There is a chatbot: a simple program, or a real AI if you switch it on. Thai and English. Built to run inside LINE: sign in with LINE, and write to the bot in a LINE chat.

| Guide | For |
|---|---|
| [`docs/DEPLOY.md`](./docs/DEPLOY.md) | Putting the app online, backups |
| [`docs/LINE-SETUP.md`](./docs/LINE-SETUP.md) | Signing in with LINE, the LINE bot |
| [`docs/CHATBOT.md`](./docs/CHATBOT.md) | Simple program or real AI, what is sent, what it costs |
| [`docs/PRIVACY.md`](./docs/PRIVACY.md) | What is stored, who can see it, download and deletion |
| [`docs/DEMO.md`](./docs/DEMO.md) | The clickable demo on GitHub Pages |
| [`docs/PLAN.md`](./docs/PLAN.md), [`CLAUDE_HANDOFF.md`](./CLAUDE_HANDOFF.md) | Milestones, original brief |

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 7 + PostgreSQL · sharp · Vitest.
Free hosting target: Vercel + Neon + Cloudflare R2.

> This Next.js version has breaking changes. Before writing code, read the guides in `node_modules/next/dist/docs/` (see `AGENTS.md`).

## Quick start

```bash
docker compose up -d          # local PostgreSQL (dev + test databases)
cp .env.example .env.local    # set SESSION_SECRET: openssl rand -base64 32
npm ci
npm run db:migrate            # create tables
npm run db:seed               # demo users Alex and Sam
npm run dev                   # http://localhost:3000 (log in as a demo user)
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js dev server / production build / run the build |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm test` | Vitest on the PostgreSQL **test** database (it wipes its tables) |
| `npm run db:migrate` | Create/apply migrations in development |
| `npm run db:deploy` | Apply existing migrations (production/preview, run by hand) |
| `npm run db:seed` | Insert demo users (refuses to run in production) |
| `npm run preflight` | Check the environment variables before a deployment |
| `npm run book:create -- --name "…"` | Make the real book and print the invite code for its first person. For the real site add `--env-file <file>` |
| `npm run backup` / `backup:restore` | Copy database and photos to your computer / put them back |
| `npm run book:remove -- --name "…"` | After a restore: take out a person who had left the book since the backup ([DEPLOY.md](docs/DEPLOY.md), "Restore") |
| `npm run files:cleanup` | Try again to delete photo files that could not be deleted |
| `npm run load:check` | Measure the pages with 600 photos and with everything else as full as it can be |
| `npm run demo:dev` / `demo:build` | Static UI demo with sample data (GitHub Pages, see docs/DEMO.md) |

## Layout

```
app/            pages and API routes (route group (liff) = signed-in area)
components/     UI (ui, shell, trip, place, memory, media, search, planner, book, ...)
features/       business logic per feature: core.ts (database), schema.ts (validation),
                actions.ts (Server Actions), service.ts (reads for pages)
lib/            db, i18n, "today" where the person is, storage (local / R2), ai (chat providers), line, security helpers
prisma/         schema and migrations
public/         icons, and sw.js: shows a saved trip when there is no internet
tests/          Vitest suites (isolation between couples, sign-in, search, planner, chat, LINE bot, export, deletion, ...)
```

## Security rules of this codebase

- Every page, action and API route calls `requireMember()` (`features/auth/dal.ts`); the couple space always comes from the session, never from user input.
- All input is validated on the server with zod; error messages are i18n keys.
- Who someone is, LINE's server says, never the browser. The only way into a book is an invite code.
- Photos and pictures of tickets are re-encoded (EXIF/GPS removed), stored with random keys outside `public/`, and served only through `/api/media/[id]` and `/api/tickets/[id]` after a membership check. No browser may keep the picture of a ticket.
- The chat belongs to one person: the partner cannot read it. Every message is checked for self-harm or danger first (`lib/security/crisis.ts`); then the bot is skipped and helplines are shown. Message text is never logged. A real AI gets only the memories this person has allowed.
- A webhook call from LINE is read only after its signature was checked.
- A letter for later is never sent to the one it is for before they have opened it, and that is not before its day by the server's clock (`features/letters/core.ts`). The database refuses an earlier opening as well.
- What belongs to one person, that person deletes alone; the whole book goes only if both agree.
- The browser stores no page of the app, except one trip if somebody asks for it (`features/offline`): a page without scripts, wiped when they log out.
- Secrets live in environment variables only (`.env.local` is git-ignored).
