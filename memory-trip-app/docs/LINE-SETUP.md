# Setting up LINE

LINE is used for two separate things. Each one needs its own *channel* in the [LINE Developers Console](https://developers.line.biz/console/), and each works without the other:

| | Part 1: signing in | Part 2: the bot |
|---|---|---|
| What it does | Opens the app inside LINE and signs you in | Lets you write to the chatbot in a LINE chat |
| Channel type | LINE Login | Messaging API (comes with a LINE Official Account) |
| Variables | `LINE_CHANNEL_ID`, `LINE_LIFF_ID` | `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN` |
| Needed | Yes: it is the only way to sign in on Production | No |

> **Both channels must be under the same *provider*.** LINE gives a person one user ID per provider. With two providers the bot sees a different ID than the sign-in did, so it cannot know who is writing. A channel can **never** be moved to another provider later ([getting user IDs](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/)).

Never put the values in chat, e-mail or git. They belong in `.env.local` on your computer and in the environment variables of the host.

## Part 1: signing in

You need a LINE account with an e-mail address and a password, and the address of your site (`https://<your-domain>`, see [DEPLOY.md](DEPLOY.md)).

A few words first:

- A **provider** is the name under which you offer apps, for example your own name.
- A **channel** belongs to a provider and connects one app to LINE.
- A **[LIFF](https://developers.line.biz/en/docs/liff/overview/) app** is a normal web page that LINE opens inside its own app. LINE tells the page who is looking at it. Here that page is `/login`.

> **How sure is this?** LINE's documentation could not be opened while this was written, only read through a search engine. Buttons in the console may have other names by now; the linked page is always right. Points marked *(not confirmed)* were found nowhere.

### 1. Make the channel

1. Open the [LINE Developers Console](https://developers.line.biz/console/) and sign in with your LINE account ([how](https://developers.line.biz/en/docs/line-developers-console/login-account/)).
2. Create a provider. Do you already have one with a bot for this app? Then use that one, for the reason in the box above.
3. In the provider, create a channel of the type **LINE Login** ([steps](https://developers.line.biz/en/docs/line-login/getting-started/)):
   - *Region to provide the service*: **Thailand**. It cannot be changed later.
   - *App types*: **Web app**.
   - Name, icon and description are what your partner sees when LINE asks for permission.
4. On the tab *Basic settings* copy the **Channel ID** (digits only). This is `LINE_CHANNEL_ID`.

You do not need the *channel secret* that is shown there. A *callback URL* is not needed either: it is for sign-ins without LIFF *(not confirmed)*.

### 2. Add the LIFF app

In the same channel open the tab **LIFF** and press **Add** ([all fields explained](https://developers.line.biz/en/docs/liff/registering-liff-apps/)):

| Field | Value | Why |
|---|---|---|
| Size | **Full** | The app uses the whole screen |
| Endpoint URL | `https://<your-domain>/login` | Exactly this page. LINE only comes back to addresses that begin with it ([`liff.login`](https://developers.line.biz/en/reference/liff/#login)) |
| Scopes | **openid** and **profile** | `openid` gives the signed proof of who you are, `profile` your name in it |
| Everything else | as it is | |

After saving you see two things:

- the **LIFF ID**, for example `1234567890-AbcdEfgh`. This is `LINE_LIFF_ID`. It always begins with the Channel ID of its channel.
- the **LIFF URL**, `https://liff.line.me/<LIFF ID>`. This link opens your book inside LINE.

### 3. Publish the channel

A new channel is *Developing*. Only people with the role Admin or Tester can sign in then ([roles](https://developers.line.biz/en/docs/line-developers-console/managing-roles/)), so your partner could not. Click the word **Developing** at the top of the channel and publish it ([how](https://developers.line.biz/en/docs/line-login/getting-started/)). This cannot be undone.

Publishing does not open your book to others. Anybody who finds the link can sign in to *LINE*, but the app then says "You are not in this book", and nothing about them is stored.

### 4. Give the app the two values

In Vercel, add both variables to **Production** only, then deploy again: a running site does not notice new variables ([Vercel: environment variables](https://vercel.com/docs/environment-variables)).

```
LINE_CHANNEL_ID=1234567890
LINE_LIFF_ID=1234567890-AbcdEfgh
```

Neither value is secret. Previews do not need them: their addresses change, LINE knows only one, and they have the demo sign-in.

### 5. Make your book and go in

Nobody can sign up in this app. The only way in is an invite code, and you make the first one on your computer.

1. The command needs the address of the real database. Put it into a file called `.env.vercel.production` in the folder `memory-trip-app`. Either write the file by hand, with this one line (the *pooled* string from [DEPLOY.md, step 1](DEPLOY.md)):

   ```
   DATABASE_URL="<production string>"
   ```

   or let Vercel write it with [`vercel env pull`](https://vercel.com/docs/cli/env) (section 12 of [DEPLOY.md](DEPLOY.md) shows how). Values of the type *Secret* cannot be read back, so they are empty in that file; then fill in this one line by hand.

2. Make the book:

   ```
   cd memory-trip-app
   npm run book:create -- --env-file .env.vercel.production --name "Our trips"
   ```

   First it prints which database it talks to: check that this is the real one. Then it prints your code, once.

3. Delete the file. It holds the password of your database. (Git ignores every file whose name begins with `.env`, so it cannot be uploaded by accident.)

Does Windows PowerShell answer "Give the book a name" although you did? Then it has swallowed the lonely `--`. Use `npx tsx scripts/book/create.ts --env-file .env.vercel.production --name "Our trips"`.

The code works one time, for 24 hours. In the database there is only a fingerprint of it (a hash), so nobody can look it up. Lost it? Run the command again as long as nobody is in the book; the old code stops working.

Now open your **LIFF URL** on your phone. The easiest way is to send it to yourself in a LINE chat and tap it. LINE asks for permission once, then the app asks for the code.

### 6. Invite your partner

In the app: **Settings → Who is in this book → Invite your partner**. You get the link and a code. Send both.

1. Your partner opens the link in LINE and enters the code. It works once, for 7 days, and you can cancel it or make a new one at any time.
2. The code alone does not let anybody in. Your home page and Settings now ask you: "… wants to join this book. Is this your partner?" The name is the one from LINE, and everybody can choose that freely. If you are not sure, ask your partner before you answer.
3. After your "yes" your partner taps **Look again** and is in. After a "no" everything about that person is deleted.

Think before you say yes: whoever is in sees everything, and you cannot take it back. After that the book is full. A third person cannot get in, the database itself refuses.

In a normal browser it works too: open `https://<your-domain>` and press *Continue with LINE*.

### Try it on your phone before you deploy

LINE accepts only addresses with `https` ([rules for the endpoint URL](https://developers.line.biz/en/docs/liff/registering-liff-apps/)), and your phone cannot open `localhost` on your computer. A *tunnel* solves both: a small program gives your computer a public `https` address for a while. [Cloudflare's quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) is free and needs no account.

1. [Install `cloudflared`](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), then start it and leave it running. It shows an address like `https://some-words.trycloudflare.com`.

   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```

2. In the console add a **second** LIFF app to the same channel, with the Endpoint URL `https://some-words.trycloudflare.com/login`. The real one stays as it is.
3. Change these lines in `.env.local`. The other database name keeps the demo people Alex and Sam out of the way; it is created in the next step.

   ```
   DATABASE_URL="postgresql://memorytrip:memorytrip@localhost:5432/memory_trip_phone"
   LINE_CHANNEL_ID="1234567890"
   LINE_LIFF_ID="<LIFF ID of the second app>"
   ```

4. In a second terminal:

   ```bash
   npm run db:deploy
   npm run book:create -- --name "Test"
   npm run build && npm start
   ```

   Not `npm run dev`: in that mode Next.js refuses requests [from other addresses](https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins).
5. Open the LIFF URL of the second app in LINE on your phone and enter the code.

The address is new every time you start the tunnel, so change the Endpoint URL each time. While it runs, anybody with the address can reach the app on your computer, so stop it when you are done, and put the old lines back into `.env.local`.

### When it does not work

The page speaks Thai until you tap **English** at the top.

| What you see | What it means and what to do |
|---|---|
| "Signing in with LINE is not set up here yet."<br>"ที่นี่ยังไม่ได้ตั้งค่าการเข้าสู่ระบบด้วย LINE" | One of the two variables is missing, or they belong to different channels (the LIFF ID must begin with the Channel ID), or you did not deploy again. If it appears *after* LINE asked for permission: a scope is missing, tick `openid` and `profile`. |
| An error page **from LINE** (often "400 Bad Request") | The Endpoint URL is not exactly `https://<your-domain>/login`, or the channel is still *Developing* and this person has no role in it. |
| "LINE did not answer. Check your connection and try again."<br>"ติดต่อ LINE ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง" | No connection, a mistyped LIFF ID, or the clock of the phone is wrong. Set the clock to automatic and try again. |
| "LINE did not confirm the sign-in. Please try again."<br>"LINE ยืนยันการเข้าสู่ระบบไม่สำเร็จ ลองอีกครั้งนะ" | LINE's proof is valid for one hour, and the app has already asked for a new one. Try again; if it stays, check the clock of the phone. |
| "You are not in this book"<br>"คุณไม่ได้อยู่ในสมุดเล่มนี้" | You have not used an invite code yet: enter it there. If you were in the book before, one of these has happened: your account was deleted (*Leave the book*), the whole book was deleted, you are signed in to LINE with another account, or the channel was made anew under another provider, where LINE gives everybody a new ID ([user IDs](https://developers.line.biz/en/docs/messaging-api/getting-user-ids/)). To come back you need a new code and a new "yes". |
| "Your partner was asked. As soon as they say yes, you are in."<br>"ถามแฟนของคุณแล้ว พอแฟนกดตกลง คุณก็เข้าสมุดได้เลย" | The code was right. The other person has to say yes, on their home page or in Settings. Then tap *Look again*. |
| "This code does not work. Check it for typing mistakes, or ask for a new one: a code works once, and only for a few days."<br>"รหัสนี้ใช้ไม่ได้ ลองดูว่าพิมพ์ถูกไหม หรือขอรหัสใหม่ เพราะแต่ละรหัสใช้ได้ครั้งเดียวและอยู่ได้ไม่กี่วัน" | Mistyped, already used, too old, or replaced by a newer one. The app does not say which, so that nobody can find codes by trying. |
| "Too many tries. Wait 15 minutes and try again."<br>"ลองหลายครั้งเกินไป รอ 15 นาทีแล้วลองอีกครั้ง" | Five codes in 15 minutes. Wait and try again. |

### How the check works

The page asks LINE for an *ID token*, a proof signed by LINE, and sends only that to our server. The server asks LINE whether it is real ([verify ID token](https://developers.line.biz/en/reference/line-login/#verify-id-token)) and looks at the answer itself as well: made by LINE, for this channel, not expired. LINE recommends exactly this, and warns against believing a user ID that the browser sends ([using user data safely](https://developers.line.biz/en/docs/liff/using-user-profile/)). After that our own session takes over, and LINE's tokens are removed from a normal browser. Signing out ends that session on all your devices.

**One thing we cannot prevent.** Inside the LINE app, LINE hands the ID token over in the address of the page. So a link that somebody has prepared with *their own* fresh token signs you in as *them*, and what you then write in the chat ends up in their chat. Our server cannot see the difference, because the token is real. Only the other person in your book could do this: the token of a stranger opens nothing. Open the book through your own LIFF URL, and look at the name under **Settings → Account** if something seems odd.

### LIFF app or LINE MINI App?

LINE plans to merge LIFF into **LINE MINI App** and [recommends](https://developers.line.biz/en/news/2025/02/12/line-mini-app/) making new apps as a MINI App. We use a LIFF app all the same:

- LINE says that existing and future LIFF apps keep working after the merge (same page).
- A MINI App brings what a public service needs, such as being found in LINE. A book for two people has no use for that.

If you want one later: since March 2026 [anyone may publish one in Thailand](https://developers.line.biz/en/news/2026/03/11/line-mini-app). Make it under the **same provider**, so that you both keep your user IDs. A MINI App uses the same SDK, so new values for the two variables should be enough *(not confirmed)*.

## Part 2: the bot

You write to the chatbot in a normal LINE chat, and the same conversation shows up on the chat page of the app. This part is optional.

**Before you start:** the site is online ([DEPLOY.md](DEPLOY.md)), Part 1 works, and both of you have signed in once. The bot recognises you by that sign-in.

**Decide who manages the account.** That person has more access than the other one, see [Who can read the messages](#who-can-read-the-messages). Tell each other.

### 1. Create the LINE Official Account

A [LINE Official Account](https://developers.line.biz/en/docs/messaging-api/getting-started/) is the "person" you will be chatting with.

1. Open the [sign-up page](https://account.line.biz/signup) and sign in with your LINE account or an e-mail address. LINE calls this a *Business ID*.
2. Fill in the form. The name you choose is what you will see in LINE, for example "Trip bot".
3. The account then appears in the [LINE Official Account Manager](https://manager.line.biz) (below: *the Manager*).

The free plan is enough. You do not need a verified badge.

### 2. Switch on the Messaging API, under the right provider

The [Messaging API](https://developers.line.biz/en/docs/messaging-api/overview/) is what lets a program answer in that chat.

1. In the Manager open **Settings → Messaging API** and enable it.
2. LINE asks for a provider. **Choose the same provider as in Part 1.** Do not create a new one.

> **This choice is final.** LINE writes: "Once you assign a provider to manage your LINE Official Account, you can't change or de-assign the provider" ([getting started](https://developers.line.biz/en/docs/messaging-api/getting-started/)). If it went wrong, create a new Official Account and start again.

### 3. Turn off what LINE does by itself

In the Manager open **Settings → Response settings**:

| Setting | Set it to | Why |
|---|---|---|
| Chat | **Off** | With it on, whoever manages the account can read and answer your messages by hand |
| Greeting message | **Off** | The bot says hello itself |
| Auto-response messages | **Off** | Otherwise you get two answers. LINE recommends this too ([building a bot](https://developers.line.biz/en/docs/messaging-api/building-bot/)) |
| Webhook | **On** | It sends your messages to the app. If it cannot be switched on yet, do it in step 5 |

### 4. Copy two values into the app

Open the [LINE Developers Console](https://developers.line.biz/console/) → your provider → the channel of type *Messaging API*.

| Variable | Where to find it |
|---|---|
| `LINE_CHANNEL_SECRET` | Tab **Basic settings** → *Channel secret*. It proves that a call really comes from LINE ([signature](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/)) |
| `LINE_CHANNEL_ACCESS_TOKEN` | Tab **Messaging API** → *Channel access token (long-lived)* → **Issue**. It lets the app answer. It does not expire ([tokens](https://developers.line.biz/en/docs/basics/channel-access-token/)) |

1. In Vercel add both under **Settings → Environment Variables**, for **Production** only, as type [Secret](https://vercel.com/docs/environment-variables/sensitive-environment-variables) (older screens say *Sensitive*).
2. **Redeploy.** New values only reach a new deployment ([Vercel](https://vercel.com/docs/environment-variables)).

The channel secret here is **not** the one of the LINE Login channel from Part 1.

### 5. Connect LINE to the app

In the console, tab **Messaging API** ([LINE's steps](https://developers.line.biz/en/docs/messaging-api/building-bot/)):

1. **Webhook URL → Edit.** Enter `https://<your site>/api/line/webhook` and click **Update**. A [webhook](https://developers.line.biz/en/docs/messaging-api/receiving-messages/) is an address that LINE calls when somebody writes.
2. Click **Verify**. It should say *Success*. If it says *timeout*, the site was asleep: click again.
3. Switch **Use webhook** on.
4. Switch **Webhook redelivery** on. LINE then tries again when the app did not answer. The app handles every message only once, so you do not get two answers.
5. Switch **Error statistics aggregation** on. LINE then lists failed calls on a tab called *Webhook errors*, except those of the *Verify* button ([error statistics](https://developers.line.biz/en/docs/messaging-api/check-webhook-error-statistics/)).
6. Leave **Allow bot to join group chats** off. That is how LINE delivers it ([group chats](https://developers.line.biz/en/docs/messaging-api/group-chats/)). The app ignores groups anyway.

### 6. Try it

1. On the same tab scan the QR code and add the account as a friend. The bot says hello in Thai and English.
2. Write something. The answer arrives after a moment, and both messages are on the chat page of the app.
3. Send a sticker. The bot says that it can only read text.
4. If you can, let somebody else add the bot. They only get a short text saying that it does not talk to them.

### Who can read the messages

- **Your partner:** not in the app. There each of you sees only your own chat.
- **Whoever manages the LINE account:** possibly. The bot says so in its hello. With *Chat* switched off, the Manager should not show your messages, but **that person can switch it on again at any time, and the other one may not notice**.
- **LINE:** the messages go through LINE's servers.

So write private things on the chat page of the app, not in LINE.

**Taking a message back:** use *Unsend* in LINE. The app then deletes the message and its answer as well. LINE wrote in 2022 that this did not work for people **in Thailand and Taiwan** in chats with an Official Account ([news](https://developers.line.biz/en/news/2022/08/17/unsend-event-updated/)). If *Unsend* is missing or the message is still in the app, use **Clear chat** in the app. If a real AI is switched on, the AI service has already received the message by then.

### What it costs

- **Answering is not counted.** The app only answers people who wrote first ("reply"). It never sends messages by itself ("push"), and only those are counted ([pricing](https://developers.line.biz/en/docs/messaging-api/pricing/)).
- **Thailand, from 1 February 2027:** answering stays free for the first 25,000 messages a month, far more than two people need. **But accounts must be registered to keep answering** ([LINE's notice, Thai](https://lineforbusiness.com/th/news/20261030), [five points to know, Thai](https://lineforbusiness.com/th/news/20261030-WJF)). An account without an agency has to follow LINE's own registration steps. A [report](https://www.relevantaudience.com/social-media-marketing/line-reply-api-registration-steps-february-2027/) says that LINE published them on 21 December 2026 and that registering is free. **Look for the newest notice on [LINE for Business](https://lineforbusiness.com/th) and register before that date.**

### When it does not work

Look first at *Webhook errors* in the console and at the [logs in Vercel](https://vercel.com/docs/logs/runtime). The logs never show texts, tokens or LINE user IDs.

| What you see | Reason | What to do |
|---|---|---|
| *Verify* says 401 | Wrong channel secret | Copy it again from **Basic settings** of the *Messaging API* channel, then redeploy |
| *Verify* says 503, log: `line webhook: not set up, missing: …` | That variable is empty | Add it, then redeploy |
| *Verify* says 404 | Wrong address | It must end in `/api/line/webhook` |
| *Verify* cannot get in on a Preview address | Vercel's own login protects it ([deployment protection](https://vercel.com/docs/deployment-protection)) | Use the Production address |
| *Verify* works, but the bot is silent | *Use webhook* is off, or LINE refused the answer | Check step 5. Log `line reply: failed: 401` = wrong access token. `429` = too many messages for LINE. `400` = the answer came too late or twice |
| Silent since February 2027 | Perhaps the account is not registered | See [What it costs](#what-it-costs) |
| "This bot only talks with the two people…", but you are one of them | You never signed in to the app with LINE, or the two channels have different providers | Sign in once. If that does not help, compare the providers (step 2) |
| Every answer comes twice | *Auto-response messages* is on | Step 3 |
| "I can't answer right now" | The database or the chatbot has a problem | Try again. If it stays, look for `chat:` and `line bot:` in the logs |

**A value got into the wrong hands?** Issue a new channel secret (*Basic settings*) and a new access token (*Messaging API*). The old ones stop working. Put the new ones into Vercel and redeploy.

### Not confirmed

Checked on 23 December 2026, without a real LINE account:

- The names of the buttons come from LINE's documentation. The screens may look a little different.
- That *Chat: Off* hides the messages from the person who manages the account is what guides say ([example, Japanese](https://colet-lab.jp/column/line/line-response-mode-switch-chat-bot/)). We found no such promise from LINE. Nor do we know whether messages from that time appear once *Chat* is switched on.
- Whether *Unsend* works in Thailand today in a chat with an Official Account.
- LINE's Thai notices about 2027 were only seen through a search engine. One place says that everybody registers through an agency, another that accounts without one register by themselves. What happens to accounts that do not register is not written there.
