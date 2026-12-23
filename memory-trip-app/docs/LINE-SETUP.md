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

*Written with milestone M7.*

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
