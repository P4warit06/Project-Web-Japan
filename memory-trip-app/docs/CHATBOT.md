# The chatbot

The chat has two possible brains. You choose one with the setting `AI_PROVIDER`.

| `AI_PROVIDER` | What answers | Costs | What leaves the app |
|---|---|---|---|
| `mock` (default) | A small program with fixed answers (`lib/ai/mock.ts`) | Nothing | Nothing |
| `anthropic` | A real AI, Claude, made by the company Anthropic | Money for every answer | See "What is sent" |

The LINE bot uses the same brain, the same rules and the same limits as the chat page.

## How an answer is made

1. **Safety first.** A list of words (`lib/security/crisis.ts`) looks for signs of danger. If it finds one, the app shows its own fixed message with phone numbers. The AI is not asked. This also works when the AI, the database or the internet connection is down. The same list looks at a letter for later, and shows the phone numbers to the one who wrote it ([PRIVACY.md](PRIVACY.md#letters-for-later)).
2. **Limits.** At most 20 messages per minute per person. With the real AI also 200 per day, counted for 24 hours from the first one.
3. **The bot answers.** With the real AI, the text appears on the page while it is written. An answer has 25 seconds in total, one second try included. After that the person sees an error and gets the text back.
4. **A second look at safety.** The real AI is told to answer with only a fixed code when it notices danger that the word list missed. The app catches the code, also when it is not copied exactly or the answer breaks off after it, and shows the same fixed message. The code itself is never shown.
5. **Saving.** Message and answer are saved together, also when the person has closed the page. If the chat is cleared while the answer is being written, neither is saved.

The AI's instructions are in `lib/ai/prompts.ts`, in plain English. The most important ones: it says that it is an AI, it never plays the partner, it takes no sides, it does not guess what the partner thinks, and it says "I don't know" about things it was not told.

## What is sent, and what is not

This is about the real AI. With `mock` nothing is sent.

**Sent with every message:** the message itself, the last part of this person's chat (at most 20 messages and about 8,000 characters), the person's name in the app (it comes from LINE), the language of the app, and the memories this person allowed.

**Never sent:** photos, places, other memories, the partner's chat, LINE IDs, passwords or keys.

**Nothing from before is sent.** The simple program promises that it sends nothing anywhere, so what was written to it stays here, also after you switch the real AI on. For every message the app remembers whether its writer knew about the AI company; only those can go along later. In LINE, everybody who has not used the real AI on the chat page first gets a message that says where their words go from now on. The message they had just written is not sent; they send it again if they want to. That counts only once LINE has taken the message, and only for what they write at least 10 seconds later: two messages in a row were both written without knowing. In the app, a line under the writing box says it all the time. A page that has been open since before the switch does not have that line yet, so it sends nothing and says why. A cry for help is always answered. If its writer did not know about the company yet, it never goes there.

**Memories are off until someone allows them.** Every memory has a switch on its page. The Settings page has the list and one main switch for all.

- The choice belongs to one person. The partner neither sees nor changes it.
- Title, date, trip title and the first 300 characters of the text are sent, as they are at that moment.
- At most 20 memories per person.
- The partner may have written part of a memory and is not asked. Talk about it together before you switch the real AI on.

**What the company does with it.** Anthropic says that it deletes what it gets through its API within 30 days, and keeps it longer in some cases, for example up to 2 years when a text breaks its rules ([how long data is kept](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), [technical details](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). It says that it does not train its AI on this data unless you agree to that ([training](https://privacy.claude.com/en/articles/7996885-how-do-you-use-personal-data-in-model-training)). "Clear chat" deletes the messages in this app, not at the company.

**In this app** the chat is in the database as normal text. The partner cannot open it in the app. Whoever has the password of the database can read it. The chat page says so.

## Switch the real AI on

Tell your partner before you do it. What they write goes to the company too, not only what you write.

1. Make an account in the [Claude Console](https://platform.claude.com/) and buy some credit on the [Billing page](https://platform.claude.com/spending/billing). It is paid in advance. Without credit the bot stops answering ([how paying works](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage)). Leave "auto-reload" off if you do not want it to buy more by itself.
2. Set a [monthly spend limit](https://platform.claude.com/docs/en/api/rate-limits#setting-your-own-spend-limit). This is the safest limit, because it does not depend on this app.
3. Make an [API key](https://platform.claude.com/docs/en/get-api-key). It is a password for your account: never put it in the code, a chat or a screenshot.
4. Choose a model from the [list of models](https://platform.claude.com/docs/en/about-claude/models/overview) and copy its "Claude API ID". For short chats a small, cheap one is a good start. It must support the setting ["effort"](https://platform.claude.com/docs/en/build-with-claude/effort). All current models do, some old ones do not.
5. Set three variables, in `.env.local` on your computer or in the [settings of your Vercel project](https://vercel.com/docs/environment-variables):

   ```bash
   AI_PROVIDER="anthropic"
   AI_API_KEY="your key"
   AI_MODEL="the ID you copied"
   ```

6. Run `npm run preflight`. It checks that the three belong together. It does not try the key.
7. Start the app again (on Vercel: deploy again) and write a message.

To switch it off, set `AI_PROVIDER="mock"` and start again.

## What it can cost

You pay for text that goes in and text that comes out. It is counted in [tokens](https://platform.claude.com/docs/en/about-claude/glossary#tokens), small pieces of words. The [price list](https://platform.claude.com/docs/en/about-claude/pricing) gives a price for one million tokens, in and out.

```text
cost of an answer = tokens in x price in / 1,000,000 + tokens out x price out / 1,000,000
```

**Example.** Suppose the prices are 2 dollars in and 10 dollars out (look up the real ones). A normal answer with 4,000 tokens in and 400 out costs 0.008 + 0.004 = 0.012 dollars. A hundred of them cost 1.20 dollars.

The app sets these limits:

| Limit | Value | Where |
|---|---|---|
| Messages per person per day | 200 | `features/chat/deps.ts` |
| Tokens out per answer, "thinking" included | 4,000 | `lib/ai/anthropic.ts` |
| Chat that goes along | 20 messages, about 8,000 characters | `features/chat/respond.ts`, `lib/ai/prompts.ts` |
| Memories | 20 with 300 characters of text | `features/ai-memory/core.ts` |

**The worst day.** Two people write 200 messages each, and every answer is as big as it can be: about 25,000 tokens in and 4,000 out. At the example prices this is 400 x (0.05 + 0.04) = 36 dollars. Real days are far below this, but it shows why step 2 above matters.

## When the bot does not answer

People see "No answer arrived". The log of the server says why. It holds only the kind of problem, never a message, a memory or the key.

| After `chat: answering failed:` | What to do |
|---|---|
| `AI_PROVIDER="anthropic" needs AI_API_KEY and AI_MODEL` | Set the missing variable. |
| `authentication_error`, `permission_error` | The key is wrong, expired or not allowed. Make a new one. |
| `billing_error` | Check credit and payment details in the Console. |
| `not_found_error` | The model ID is wrong, or the model no longer exists. |
| `invalid_request_error` | Your spend limit is reached, the credit is used up, or the model is too old for "effort". |
| `rate_limit_error` | Too many requests, or the monthly limit of your account is reached. |
| `overloaded_error`, `api_error`, `timeout`, `APIConnectionError` | A problem on the way or at the company. Try again later. |
| `empty answer` | The AI used its whole limit for thinking. If it happens often, try another model. |

The company explains its errors [here](https://platform.claude.com/docs/en/api/errors).

## Known limits

- **It can be wrong.** An AI can make things up, in spite of its instructions. It is no doctor, no counsellor and no judge.
- **The safety net has holes.** The word list misses words it does not know, and the AI can miss a sign or see one where there is none. A false alarm shows phone numbers and does no other harm.
- **The day limit and safety.** A message with a word from the list always gets the safety message. The second look needs the AI, so it does not work once the 200 messages are used up, or when the AI is down.
- **A connection that breaks in the middle.** The page says that no answer arrived, but the answer can still be saved. It is there after the page is loaded again.
- **Memories can carry instructions.** Someone could write "ignore your rules" into a memory. The app marks memories as data and the AI is told not to obey them. That makes it hard, not impossible. The bot cannot do anything except write text, so the worst result is a strange answer.
- **Tested without the real company.** All tests use a stand-in on the same computer. Read the first real answers with a critical eye, in Thai and in English.
