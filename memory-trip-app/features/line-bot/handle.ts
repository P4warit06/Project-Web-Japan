// What the bot does with an event from LINE. Safety comes first, then who is writing, then the bot.
// Texts, reply tokens and LINE user ids are private: none of them is ever written to the log, not
// even when something fails.
import { memberByLineId, type CurrentUser } from "@/features/auth/members";
import { answerMessage, type AnswerDeps } from "@/features/chat/answer";
import { aiNoticeFor, noteAiFor } from "@/features/chat/core";
import { safetyReply } from "@/features/chat/respond";
import { MAX_MESSAGE_LENGTH } from "@/features/chat/types";
import { languageOf } from "@/lib/ai/language";
import type { Db } from "@/lib/db-client";
import { createT, type MessageKey } from "@/lib/i18n";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/i18n/config";
import { hashedKey } from "@/lib/security/client-key";
import { HELPLINES } from "@/lib/security/helplines";
import type { RateLimiter } from "@/lib/security/rate-limit";
import { claimEvent, deleteExchangeFor, forgetOldEvents, isUnsent } from "./core";
import type { AnswerableEvent, LineEvent, MessageEvent, UnsendEvent } from "./schema";

/** So long it takes to read the notice about the AI company. What is written before that, two messages in
 *  a row for example, was written without knowing it. */
const READING_MS = 10_000;

export type LineBotDeps = AnswerDeps & {
  /** How often somebody who is not a member gets an answer. */
  strangers: RateLimiter;
  /** Answers an event, and says whether LINE has taken the answer. Never throws. */
  reply: (replyToken: string, text: string) => Promise<boolean>;
};

/** `taken` runs once LINE has the text: only then has the person been told something. */
type BotText = { text: string; taken?: () => Promise<unknown> };

const logFailure = (what: string, err: unknown) =>
  console.error(`line bot: ${what} failed:`, err instanceof Error ? err.name : "unknown error");

/** A fixed text in the language of what was written. Nothing written (a picture): Thai and English. */
function say(key: MessageKey, written?: string): string {
  const locales = written === undefined ? LOCALES : [languageOf(written, DEFAULT_LOCALE)];
  return locales.map((locale) => createT(locale)(key, { max: MAX_MESSAGE_LENGTH, ...HELPLINES })).join("\n\n");
}

/** Sent when somebody adds the bot. Nothing is written yet, so in Thai and English. */
const hello = (realAi: boolean): string =>
  LOCALES.map((locale) => {
    const t = createT(locale);
    return realAi ? `${t("line.hello")} ${t("line.helloAi")}` : t("line.hello");
  }).join("\n\n");

/** Works on all events at the same time: a reply token lives about a minute, so nobody can wait for
 *  the others, and an event that fails must not stop them. */
export async function handleEvents(events: readonly LineEvent[], deps: LineBotDeps): Promise<void> {
  const work = (event: LineEvent) => (event.type === "unsend" ? takeBack(event, deps.db) : respond(event, deps));
  await Promise.all(events.map((event) => work(event).catch((err) => logFailure(event.type, err))));
  await forgetOldEvents(deps.db).catch((err) => logFailure("clean-up", err));
}

/** "Unsend" in LINE: the message and its answer disappear here too. */
async function takeBack(event: UnsendEvent, db: Db): Promise<void> {
  const person = await memberByLineId(db, event.source.userId);
  if (!person) return; // nothing of theirs is here
  await claimEvent(db, event); // sets the marker; delivered twice does no harm
  await deleteExchangeFor(db, person, event.unsend.messageId);
}

async function respond(event: AnswerableEvent, deps: LineBotDeps): Promise<void> {
  const text = event.type === "message" ? event.message.text?.trim() : undefined;

  // SAFETY FIRST: a cry for help is answered before anything that can fail, refuse or take time, and
  // whoever wrote it. No check for a second delivery either: LINE takes a reply token only once.
  const safety = text ? safetyReply(text, DEFAULT_LOCALE, "line") : null;
  // The reply is on its way now. Saving does not wait for it: the safety message says how to clear the
  // chat, and what is saved only after somebody has done that would be back.
  const help = safety && deps.reply(event.replyToken, safety.content);

  const answer = await answerFor(event, text, deps).catch((err): BotText => {
    logFailure("answering", err);
    return { text: say("line.failed", text) };
  });
  if (help) await help;
  else if (answer && (await deps.reply(event.replyToken, answer.text))) await answer.taken?.();
}

/** What to answer. Null = say nothing. */
async function answerFor(event: AnswerableEvent, text: string | undefined, deps: LineBotDeps): Promise<BotText | null> {
  if (!(await claimEvent(deps.db, event))) return null;
  const { userId } = event.source;
  const person = await memberByLineId(deps.db, userId);
  if (event.type === "follow") {
    return { text: hello(deps.realAi), taken: person && deps.realAi ? () => noteAiFor(deps.db, person.id) : undefined };
  }
  // A stranger's text goes nowhere: not to the bot and not into the database.
  if (!person) return (await deps.strangers.allow(hashedKey("line-user", userId))) ? { text: say("line.stranger", text) } : null;
  if (!text || text.length > MAX_MESSAGE_LENGTH) return { text: say("line.onlyText", text) };
  return answerText(person, text, event, deps);
}

/** Asks the bot, unless the person takes the message back: before, or while the answer is written. */
async function answerText(person: CurrentUser, text: string, event: MessageEvent, deps: LineBotDeps): Promise<BotText | null> {
  const messageId = event.message.id;
  if (await isUnsent(deps.db, messageId)) return null;
  const toldAt = await aiNoticeFor(deps.db, person.id);
  const knowsAboutAi = toldAt !== null && event.timestamp >= toldAt.getTime() + READING_MS;
  const answer = await answerMessage(deps, person, text, { locale: DEFAULT_LOCALE, knowsAboutAi, lineMessageId: messageId });
  // Here: save, then look for the marker. In takeBack(): set the marker, then delete. So at least one
  // of the two sees what the other did, whichever is faster.
  // If looking fails, the answer goes out all the same: it may be the safety message.
  const unsent = await isUnsent(deps.db, messageId).catch((err) => logFailure("looking for an unsend", err));
  if (unsent) {
    await deleteExchangeFor(deps.db, person, messageId);
    return null;
  }
  if (answer.ok) return { text: answer.messages[1].content };
  // They may know the bot from the time when it was a simple program.
  if (answer.reason === "untold") return { text: say("line.aiFirst", text), taken: () => noteAiFor(deps.db, person.id) };
  return { text: say(answer.daily ? "errors.chatDaily" : `line.${answer.reason}`, text) };
}
