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

*Written with milestone M8.*
