# Deploying to Vercel (free stack)

Stack: **Vercel Hobby** (app) + **Neon** (PostgreSQL) + **Cloudflare R2** (photos). Cost for two people: 0 baht/month if you stay inside the free tiers (limits change: re-check the pricing pages when you sign up). A real AI in the chat is optional and costs money, see [CHATBOT.md](CHATBOT.md).

There are two copies of the site:

- **Production** is your real book. The only way in is LINE, with an invite code.
- **Preview** is for trying out changes. It has the *demo sign-in* (pick Alex or Sam) and demo data only. The demo sign-in cannot be switched on in Production (`features/auth/dev-login.ts`, covered by tests).

> **How sure is this?** The app, the backup and all checks were run with a local PostgreSQL and local photos. Vercel, Neon, R2 and the real LINE need accounts, so nobody has tried those steps here. Buttons may have other names by now; the linked page is always right.

## Launch checklist

In this order. Each line says where it is explained.

1. [ ] Accounts, and a billing alert where one is offered ([0](#0-prerequisites))
2. [ ] Database with its tables ([1](#1-database-neon)), private photo bucket ([2](#2-photos-cloudflare-r2))
3. [ ] Vercel project with its variables ([3](#3-vercel-project)). From now on you know the address of your site.
4. [ ] LINE sign-in: channel, LIFF app, publish, two variables ([LINE-SETUP.md](LINE-SETUP.md), part 1, steps 1 to 4)
5. [ ] `npm run preflight` for Production shows no failure ([12](#12-preflight-check-an-environment-before-you-deploy))
6. [ ] Deploy to Production ([11](#11-deploy-with-github-actions-the-method-you-chose)) and look at it ([6](#6-verify-the-deployment-checklist))
7. [ ] Make your book with `npm run book:create`, sign in on your phone, invite your partner ([LINE-SETUP.md](LINE-SETUP.md), part 1, steps 5 and 6)
8. [ ] Upload one photo, make the first backup, and restore it on your computer ([7](#7-backups)). **Only then** put in photos you would miss.
9. [ ] Read [PRIVACY.md](PRIVACY.md) together: who can see what, and how to leave.
10. [ ] If you want: the bot in LINE ([LINE-SETUP.md](LINE-SETUP.md), part 2) and a real AI ([CHATBOT.md](CHATBOT.md)).

## 0. Prerequisites

- The code is on GitHub (it is: `P4warit06/Project-Web-Japan`).
- Node 22 and `npm ci` work on your machine (`cd memory-trip-app && npm ci`).
- You can create free accounts at [Neon](https://neon.com), [Cloudflare](https://dash.cloudflare.com/sign-up) and [Vercel](https://vercel.com/signup) (sign in to Vercel with GitHub).

## 1. Database: Neon

1. Create **two Neon projects**: `memory-trip-preview` (test) and `memory-trip` (your real book). The [Free plan](https://neon.com/pricing) allows many. For both:
   - **Region: AWS Asia Pacific (Singapore) `aws-ap-southeast-1`**, close to Thailand. It **cannot be changed later** ([regions](https://neon.com/docs/introduction/regions)).
   - **Postgres version: 18.** All tests pass on 16 and 18; newer ones were not tried. It cannot be changed later without moving to a new project ([versions](https://neon.com/docs/postgresql/postgres-version-support)).

   > Why not one project with a *branch* for tests? A branch [has the same password as the real database](https://neon.com/docs/guides/protected-branches), starts with a copy of its data, and is [deleted after one day](https://neon.com/docs/guides/branch-expiration) unless you switch that off.
2. In each project open **Connect** and copy two connection strings ([Neon + Prisma guide](https://neon.com/docs/guides/prisma)). The switch **Connection pooling** changes between them:
   - **On** (host contains `-pooler`) → `DATABASE_URL`, used by the running app.
   - **Off** (no `-pooler`) → `DIRECT_URL`, used only by migrations and backups.
3. Write them into two files in `memory-trip-app/`, `.env.neon-preview` and `.env.neon-production`. Git ignores both. In a file the password does not end up in the history of your terminal. They hold real passwords, so keep the strings in your password manager as well.

   ```
   DATABASE_URL="<string with -pooler>"
   DIRECT_URL="<string without -pooler>"
   ```
4. Create the tables from **your computer** (explicit, so a Vercel build can never change production by accident). The same line works on Mac, Windows and Linux:

   ```bash
   cd memory-trip-app
   node --env-file=.env.neon-preview node_modules/prisma/build/index.js migrate deploy
   ```

   Do the same with `.env.neon-production`. It applies the migrations in `prisma/migrations` and nothing else. Run it again **before** you deploy a version that has a new folder in `prisma/migrations`; it skips the ones already applied.

> **Heads-up:** on the free plan you can set the database back by [at most 6 hours](https://neon.com/pricing). For anything older you need your own copy, see [Backups](#7-backups).

## 2. Photos: Cloudflare R2

References: [R2 buckets](https://developers.cloudflare.com/r2/buckets/), [API tokens](https://developers.cloudflare.com/r2/api/tokens/).

1. In the Cloudflare dashboard open **R2 Object Storage** and create a bucket, e.g. `memory-trip-photos`. R2 may ask you to add a payment method even for the free tier; set a billing alert.
2. **Keep it private.** Do not enable *Public access* and do not enable the `r2.dev` URL. Photos are only ever served by the app after a login check.
3. Create an **R2 API token** with **Object Read & Write**, scoped to *this bucket only*. Copy the **Access Key ID**, **Secret Access Key** (shown once) and your **Account ID**.
4. For Preview you can use a second bucket (`memory-trip-photos-preview`) or the same one; a separate bucket is cleaner.

## 3. Vercel project

References: [Monorepos / Root Directory](https://vercel.com/docs/monorepos), [Environment variables](https://vercel.com/docs/environment-variables).

1. Vercel → **Add New → Project** → import `Project-Web-Japan`.
2. **Project name: `keepmemoryiceandjapan`.** Vercel names must be lowercase, so `keepmemoryIceAndJapan` becomes `keepmemoryiceandjapan`. Production then lives at `https://keepmemoryiceandjapan.vercel.app` **if that name is still free** (first come, first served; if taken, Vercel tells you and you pick another).
3. **Root Directory: `memory-trip-app`** (click *Edit* next to it). The app lives in a subfolder; without this you get "No Next.js version detected".
4. Framework: Next.js (auto-detected). Leave build/install commands on their defaults (`postinstall` runs `prisma generate`).
5. Do not type any variables on this page: here they would count for Production and Preview at once. Click **Deploy** to create the project. This first deployment fails with `DATABASE_URL is not set`, or does not start at all. Both are fine.
6. **Settings → Environment Variables:** add the ones below, and choose the environment for each one.

| Variable | Production | Preview | Notes |
|---|---|---|---|
| `DATABASE_URL` | Neon **pooled**, project `memory-trip` | Neon **pooled**, project `memory-trip-preview` | |
| `DIRECT_URL` | leave unset | leave unset | The running site does not need it, only your computer does (migrations, backups) |
| `SESSION_SECRET` | new random value | another random value | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`, or `openssl rand -base64 32`. Never reuse between environments |
| `STORAGE_PROVIDER` | `r2` | `r2` | Required: Vercel has no persistent disk, `local` is refused on Vercel. Without the four values below the site works, but no photo can be uploaded |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | production bucket | preview bucket | |
| `CRON_SECRET` | new random value | leave unset | `openssl rand -base64 32`. Once a day Vercel calls `/api/cron/cleanup` with it ([how that works](https://vercel.com/docs/cron-jobs/manage-cron-jobs)). The call deletes what has been in the bin for 30 days, photo files that could not be deleted earlier, and old log entries, invites and counters. Without the variable it never runs: what is too old in the bin is no longer shown, but it and its photos stay stored until somebody deletes something else. And if the photo storage was down while the whole book was deleted, the photos stay there |
| `LINE_CHANNEL_ID`, `LINE_LIFF_ID` | from [LINE-SETUP.md](LINE-SETUP.md), part 1 | leave unset | Without them nobody can sign in on Production. The second begins with the first |
| `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN` | only for the bot in LINE | leave unset | [LINE-SETUP.md](LINE-SETUP.md), part 2 |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` | only for a real AI | leave unset | [CHATBOT.md](CHATBOT.md) |
| `ALLOW_DEV_LOGIN` | **do not set** | `true` | Ignored in Production even if set |
| `NEXT_PUBLIC_APP_URL` | `https://keepmemoryiceandjapan.vercel.app` | leave unset | |

   Save passwords, keys and tokens as type **[Secret](https://vercel.com/docs/environment-variables/managing-environment-variables)** (older screens say *Sensitive*). Vercel never shows them again, so keep them in a [password manager](https://en.wikipedia.org/wiki/Password_manager) as well: you need them for backups.

   A running site does not notice new or changed variables. Deploy again after every change.

7. **Region:** `vercel.json` asks for `sin1` (Singapore) to sit next to the database. Hobby allows **one** function region ([docs](https://vercel.com/docs/functions/configuring-functions/region)). If the deployment is rejected because of the region, delete the `regions` line in `memory-trip-app/vercel.json`; the app still works, just slower from Thailand.
8. From now on GitHub Actions deploys, see section 11.

## 4. Protect Preview deployments (do this before enabling the demo sign-in)

`ALLOW_DEV_LOGIN=true` lets *anyone who reaches the page* sign in as a demo user. That is only acceptable if Preview URLs are not public. In the project go to **Settings → Deployment Protection** ([docs](https://vercel.com/docs/deployment-protection)) and confirm **Vercel Authentication** is enabled for Preview deployments. If you cannot confirm it, do not set `ALLOW_DEV_LOGIN`.

## 5. Demo users for the Preview database

The demo sign-in lists the people that exist in the database. Seed the **preview** database (never production) from your computer:

```bash
cd memory-trip-app
node --env-file=.env.neon-preview --import tsx prisma/seed.ts
```

## 6. Verify the deployment (checklist)

**Preview**

- [ ] Open the Preview URL (log in to Vercel if asked). `/login` loads and lists *Alex* and *Sam*.
- [ ] Sign in, create a trip, a place and a memory.
- [ ] Upload a photo. In the Cloudflare dashboard, the object appears in the bucket under `<couple-id>/…webp`.
- [ ] Copy the photo URL, open it in a private window: you must be sent to `/login` (not see the image).
- [ ] Add a booking with a picture of an old ticket. Save the trip on your phone with the box for bookings ticked, switch on flight mode and open it. Let another phone scan the code from your screen.

**Production**

- [ ] `/login` shows **Continue with LINE**, and no list of people.
- [ ] The site protects itself. Run this and compare:

```bash
curl -sI https://<your-url>/login
```

| You must see | What it stops |
|---|---|
| `content-security-policy: … 'nonce-…' …`, with another nonce each time | Text from a page running as a program ([what this is](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)) |
| `strict-transport-security: max-age=63072000…` | Unencrypted visits ([more](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security)). Vercel may [write it a little differently](https://vercel.com/docs/cdn-security/encryption) |
| `x-robots-tag: noindex` | Your book in a search engine ([more](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Robots-Tag)) |
| no `x-powered-by` | |

The policy lists every address a page may talk to. If you ever add a service that the browser calls directly, add its address in `lib/security/csp.ts`, or the browser will block it. LINE needs only `api.line.me`, and only on the login page. Old LINE apps on Android (before 13.10) load one more script from `static.line-scdn.net`; the policy should let that through without an entry, but we could not try it.

## 6b. Known caveat to test on the first deploy

Neon's pooled connections go through PgBouncer. Prisma's `pg` adapter against a pooled Neon URL is **not something I could verify without a real Neon database**. If the app shows database errors such as *prepared statement … does not exist*, set `DATABASE_URL` to the **direct** string (no `-pooler`) as well. For two users that is fine; `DB_POOL_MAX` (default 5) limits connections per function instance.

## 7. Backups

`npm run backup` copies the database and all photos, also those of tickets and those in the bin, into one folder on your computer. `npm run backup:restore` puts such a folder into an **empty** database and the photo storage. A backup holds everything private about two people, so read [Keep it safe](#keep-it-safe) before the first one.

**How often?** After every trip, and once a month while you keep writing. Also before you apply a new migration.

### Once: prepare your computer

1. Install PostgreSQL's programs (`pg_dump`, `pg_restore`, `psql`). They must be **at least as new as your database**: `pg_dump --version` against the version in the Neon console. An older `pg_dump` [refuses to work](https://www.postgresql.org/docs/current/app-pgdump.html).
   - Mac: [`brew install libpq`](https://formulae.brew.sh/formula/libpq), then follow what it says about your `PATH`.
   - Windows: the [installer](https://www.postgresql.org/download/windows/); you need only *Command Line Tools*.
   - Linux: the package `postgresql-client`; if it is too old, use [PostgreSQL's own packages](https://www.postgresql.org/download/).
2. In Cloudflare make a second R2 token with **Object Read only** for this bucket ([permissions](https://developers.cloudflare.com/r2/api/tokens/)). A backup never has to change anything, so its key should not be able to.
3. Create the file `memory-trip-app/.env.backup`. Git ignores it. Do not call it `.env.production.local`: Next.js [loads that name by itself](https://nextjs.org/docs/app/guides/environment-variables), and your local site would then use the real database.

   ```
   DIRECT_URL="<production direct string>"
   STORAGE_PROVIDER="r2"
   R2_ACCOUNT_ID="..."
   R2_ACCESS_KEY_ID="<of the read-only token>"
   R2_SECRET_ACCESS_KEY="<of the read-only token>"
   R2_BUCKET="<production bucket>"
   ```

### Make a backup

```bash
cd memory-trip-app
npm run backup -- --to ~/memory-trip-backups --env-file .env.backup
```

It prints the new folder, for example `~/memory-trip-backups/2026-12-23T20-15-00` (the time is [UTC](https://en.wikipedia.org/wiki/Coordinated_Universal_Time)), and how many photo files are in it. Inside are `database.dump` and `photos/`.

- It checks that every photo named in the database is there and has the right size (for the small copies: that they are not empty). If one is missing or damaged, it says which, and ends with an error. The rest of the backup is good.
- Photos that the last backup already has are copied from there, so only new ones are downloaded. A damaged one is downloaded again.
- Each folder is complete. You can delete old ones without breaking newer ones.
- It refuses a folder inside a git repository, so that a backup is never committed by accident.

### Restore

Practise this once on your computer, before you need it. A backup that nobody has ever restored is only a hope.

```bash
# 1. an empty database in your local PostgreSQL (section 9)
psql "postgresql://memorytrip:memorytrip@localhost:5432/postgres" -c 'create database restore_test'

# 2. where to restore to
echo 'DATABASE_URL="postgresql://memorytrip:memorytrip@localhost:5432/restore_test"' > .env.restore
echo 'STORAGE_PROVIDER="local"' >> .env.restore

# 3. restore, then look at your book on http://localhost:3000 (pick yourself in the demo sign-in)
npm run backup:restore -- --from ~/memory-trip-backups/<folder> --env-file .env.restore
DATABASE_URL="postgresql://memorytrip:memorytrip@localhost:5432/restore_test" npm run dev
```

Afterwards delete the database (`drop database restore_test`), and the photos in `storage/uploads`: they are not encrypted there.

**In an emergency**, for the real site:

1. Make a [new, empty database](https://neon.com/docs/manage/databases) at Neon. Do not run migrations on it: the backup brings its own tables. Restoring into a database that has tables is refused, and nothing is changed.
2. Write `.env.restore` like `.env.backup`, but with the new `DIRECT_URL` and an R2 token with **Object Read & Write**.
3. `npm run backup:restore -- --from <folder> --env-file .env.restore`. If it breaks off, run it again.
4. Is the code newer than the backup? Then run `db:deploy` as in section 1.
5. **Has somebody left the book since the backup? They are back, and could sign in again.** The restore prints who is in the book. Take them out now, before the site uses this database. Had they deleted their photos too? Then add `--delete-photos`: those are back as well.

   ```bash
   npm run book:remove -- --name "<name>" --env-file .env.restore
   ```

6. Put the new pooled string into `DATABASE_URL` in Vercel and deploy.
7. **Things you deleted after the backup are back.** Delete them again, and then once more in the bin: trips, bookings, memories and photos. What was in the bin on the day of the backup is there again too, unless its 30 days are over. Also back are chats you had cleared, and messages you had taken back in LINE. **Look at your letters soon:** one you had taken back waits again, one you had changed has its old words, and both would open on their day. The restore itself ends all old sessions, invite codes and requests to delete the book, and the chatbot may use no memory until you allow it again. Everybody signs in once more.
8. **Photos you added after the backup are not in the book any more, but their files are still in R2.** The app cannot show or delete them. Look at the bucket in the Cloudflare dashboard: they are the files with a date before the restore, because the restore writes every photo of the book anew. Download what you want to keep, then delete them there.

The keys and passwords from section 3 are not in the backup. That is what the password manager is for.

### Keep it safe

- **Encrypt it.** Everybody who gets the folder can read both chats and see all photos and tickets. Two ways:
  - Save it on an external drive that is encrypted: [on a Mac](https://support.apple.com/guide/disk-utility/encrypt-protect-a-storage-device-password-dskutl35612/mac) (this erases the drive first), [on Windows](https://support.microsoft.com/en-us/windows/security/encryption/bitlocker-drive-encryption) (not with Windows Home).
  - Or pack it into one encrypted file with [age](https://github.com/FiloSottile/age). It asks for a password; leave it empty and it makes a good one. Then delete the folder.

    ```bash
    cd ~/memory-trip-backups
    tar -cz 2026-12-23T20-15-00 | age -p > 2026-12-23T20-15-00.tar.gz.age    # pack
    age -d 2026-12-23T20-15-00.tar.gz.age | tar -xz                          # open again
    ```

- **Put the password in the password manager.** Nobody can open the backup without it.
- **Not** in the repository, in a chat or an e-mail, on a shared computer, or unencrypted in a synchronised folder (iCloud, OneDrive, Google Drive). An encrypted file may lie there.
- **Do not keep only one copy** in one place: the drive can break on the same day as the site.
- **Keep it for 3 months, not for ever.** A backup still holds what one of you deleted later. Keep the last three, delete older ones, and tell your partner that they exist. When somebody leaves the book or you delete it, delete the backups too, or make a new one and delete the old ones ([PRIVACY.md](PRIVACY.md#what-can-remain-for-a-while-after-a-deletion)).

The app itself can also give each of you a ZIP with all photos and texts (Settings → *Your data*). It is good for reading later, but it cannot be restored.

## 8. Rolling back

- **Bad deployment:** Vercel → *Deployments* → the one before → **Instant Rollback** (no rebuild). On the Hobby plan you can go back [one step only](https://vercel.com/docs/deployments/rollback-production-deployment). After a rollback new deployments do not go live by themselves until you promote one.
- **Bad migration:** migrations only move forward. Make a backup before each one; then you can restore it, or write a new corrective migration. This is why migrations are run by hand and not automatically during the build.

## 9. Local development with PostgreSQL

```bash
cd memory-trip-app
docker compose up -d           # PostgreSQL 16 on 127.0.0.1:5432 (dev DB + test DB)
cp .env.example .env.local     # then set SESSION_SECRET
npm ci
npm run db:migrate             # create tables
npm run db:seed                # demo users Alex and Sam
npm run dev                    # http://localhost:3000
npm test                       # uses memory_trip_test, wipes it
```

No Docker? Install PostgreSQL yourself, or use a free Neon branch for development and set `DATABASE_URL`/`TEST_DATABASE_URL` accordingly (the test database name must contain "test").

## 10. What the logs contain

You find them in Vercel under **Logs**. On the free plan they are gone after [one hour](https://vercel.com/docs/logs/runtime), so look soon after something went wrong.

**What the app writes** has no names, titles, messages, photos, LINE IDs, passwords or addresses with IDs in them. An error looks like this:

```
request failed: GET /trips/[tripId] (render) PrismaClientKnownRequestError P1001 1095073124
```

| Part | Meaning |
|---|---|
| `GET /trips/[tripId]` | What was asked for. It is the pattern of the address, not the address |
| `(render)` | Where: `render` = a page, `action` = a form, `route` = an API address |
| `PrismaClientKnownRequestError P1001` | The kind of error. Codes with P come from the database layer: [list](https://www.prisma.io/docs/orm/v7/reference/error-reference). P1001 = the database cannot be reached |
| `1095073124` | The same number is on the error page that the person saw |

Before it is a line that begins with `⨯`, with up to five places in the code. The text of the error is left out on purpose, because the database layer writes values into it. If you need the text, make the same thing happen on your computer: with `npm run dev` nothing is hidden.

Other lines begin with `media`, `export failed`, `line login failed`, `line bot`, `line webhook`, `line reply` or `chat`, and end with a kind of error or a number.

**What Vercel writes by itself** we cannot change. For every request it keeps the [full address, the part after the `?`, and the browser](https://vercel.com/docs/logs/runtime). So internal numbers of trips and photos are in there, and LINE's one-time code when somebody signs in. That code was used up by then, and it is worth nothing without a secret that stays in the browser ([PKCE](https://developers.line.biz/en/docs/line-login/integrate-pkce/)). Only people with access to your Vercel project can see these logs.

## 11. Deploy with GitHub Actions (the method you chose)

`.github/workflows/deploy.yml` deploys with the Vercel CLI instead of Vercel's own Git integration. GitHub runs the checks, Vercel builds the site. So the passwords of the site stay at Vercel, and none of them is ever given to GitHub. `memory-trip-app/vercel.json` sets `git.deploymentEnabled: false`, so pushes do **not** also deploy through Vercel (otherwise you would get every deployment twice). If Vercel rejects that setting, turn Git deployments off in *Project Settings → Git*.

| Event | What happens |
|---|---|
| Pull request from this repository | CI (lint, type-check, tests, build) → **Preview** deployment |
| *Actions → Deploy to Vercel → Run workflow* | Choose **preview** or **production**. Production is manual on purpose |
| Pull request from a fork | Nothing runs (no secrets are shared with forks) |

**Nothing is deployed until all CI checks pass.** If the three secrets below do not exist yet, pull requests skip the deploy with a notice instead of failing.

### One-time setup

1. Create the Vercel project (section 3). Then copy its two IDs from the dashboard ([where they are](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel)): the **Project ID** (`prj_…`) from the project's *Settings → General*, and the **Team ID** (`team_…`) from the team's *Settings → General*.
2. Create a token: Vercel → [Account Settings → Tokens](https://vercel.com/account/tokens). Name it `github-actions`, choose **only this project** as its scope, and give it an expiry.
3. GitHub → repository **Settings → Secrets and variables → Actions → New repository secret**, three secrets:

   | Name | Value |
   |---|---|
   | `VERCEL_TOKEN` | the token from step 2 |
   | `VERCEL_ORG_ID` | the Team ID, `team_…` |
   | `VERCEL_PROJECT_ID` | the Project ID, `prj_…` |

4. Optional but recommended: GitHub **Settings → Environments → production → Required reviewers** (add yourself) so a production deploy needs one extra approval click.

> **Security notes.** The token can deploy to your Vercel account: keep it only in GitHub secrets, give it an expiry, and revoke it if it ever leaks. The workflow pins Vercel CLI `66.6.0`, runs the CLI with `--token` from a secret (never from user input), and has `contents: read` permission only. Third-party actions are referenced by version tag (`@v4`); pinning them to a commit SHA is stricter and can be done later.

## 12. Preflight: check an environment before you deploy

`npm run preflight` inspects an environment and **never prints secret values**. It fails (exit code 1) on mistakes that would break or endanger a deployment: missing or placeholder `SESSION_SECRET`, `localhost` database, `STORAGE_PROVIDER=local` on Vercel, missing R2 variables, the demo sign-in flag in Production, missing or mixed-up LINE variables, a secret named `NEXT_PUBLIC_…`, a pooled `DIRECT_URL`, and more. Add `--live` to also connect to the database (and check that all migrations are applied) and to write/read/delete a test object in R2.

```bash
cd memory-trip-app

# 1. your local setup
npm run preflight

# 2. a hosted environment: download its variables into a git-ignored file, check, delete
npx vercel@66.6.0 env pull .env.vercel.preview --environment=preview     # run "npx vercel@66.6.0 link" first
npm run preflight -- --target preview --env-file .env.vercel.preview --live
rm .env.vercel.preview

npx vercel@66.6.0 env pull .env.vercel.production --environment=production
npm run preflight -- --target production --env-file .env.vercel.production --live
rm .env.vercel.production
```

Limits you should know: variables of type **Secret** in Vercel [cannot be read back](https://vercel.com/docs/environment-variables/managing-environment-variables), so copy those values into the temporary file yourself (from your password manager). `--live` talks to your real database and bucket (it only runs `select 1`, reads the migration table, and writes then deletes one tiny test object).
