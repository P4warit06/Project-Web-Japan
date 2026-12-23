// The bot in LINE, from the webhook call to the reply, through the real handler. Only LINE's server
// is a stand-in: like the real one, it takes every reply token once.
import { createHmac } from "node:crypto";
import { format, inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHistoryFor } from "@/features/chat/core";
import { MAX_MESSAGE_LENGTH } from "@/features/chat/types";
import { handleWebhook, type WebhookDeps } from "@/features/line-bot/http";
import { MockProvider } from "@/lib/ai/mock";
import type { ChatProvider } from "@/lib/ai/provider";
import { createPrismaClient, type Db } from "@/lib/db-client";
import { createT, type MessageKey } from "@/lib/i18n";
import { HELPLINES } from "@/lib/security/helplines";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { DbRateLimiter } from "@/lib/security/shared-rate-limit";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const db = testDb();
const noDb = createPrismaClient("postgresql://nobody:nothing@127.0.0.1:1/none"); // nothing listens there
const SECRET = "channel-secret-for-tests";
const TOKEN = "access-token-for-tests";
const ALEX = "Ualex";
const SAM = "Usam"; // Alex's partner, in the same book
const STRANGER = "Ustranger";
const HOUR = 60 * 60_000;

let deps: WebhookDeps;
let work: (() => Promise<void>)[]; // what the route hands to after()
let replies: { replyToken: string; text: string }[]; // what LINE has accepted

/** LINE's reply endpoint. */
async function lineServer(url: string, init: RequestInit): Promise<Response> {
  const { replyToken, messages } = JSON.parse(String(init.body));
  const allowed = new Headers(init.headers).get("authorization") === `Bearer ${TOKEN}`;
  if (url !== "https://api.line.me/v2/bot/message/reply" || !allowed) return new Response(null, { status: 401 });
  if (replies.some((r) => r.replyToken === replyToken)) return Response.json({ message: "Invalid reply token" }, { status: 400 });
  replies.push({ replyToken, text: messages[0].text });
  return Response.json({ sentMessages: [] });
}

beforeEach(async () => {
  await resetDb(db);
  const { a } = await seedTwoCouples(db);
  await db.user.update({ where: { id: a.user.id }, data: { lineUserId: ALEX } });
  const sam = await db.user.create({ data: { displayName: "Sam", lineUserId: SAM } });
  await db.coupleMember.create({ data: { coupleSpaceId: a.space.id, userId: sam.id, role: "partner" } });

  [work, replies, minutesLater] = [[], [], 0];
  deps = {
    db,
    limiter: new MemoryRateLimiter(20, 60_000),
    strangers: new DbRateLimiter(db, "line-stranger", 3, HOUR),
    getProvider: () => new MockProvider(),
    realAi: false,
    env: { LINE_CHANNEL_SECRET: SECRET, LINE_CHANNEL_ACCESS_TOKEN: TOKEN },
    later: (task) => work.push(task),
  };
  vi.stubGlobal("fetch", vi.fn(lineServer));
  vi.stubEnv("SESSION_SECRET", "session-secret-for-tests");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const sign = (body: string, secret = SECRET) => createHmac("sha256", secret).update(body).digest("base64");

function call(body: string, signature: string | null = sign(body)): Promise<Response> {
  const headers = new Headers(signature === null ? {} : { "x-line-signature": signature });
  return handleWebhook(new Request("https://app.test/api/line/webhook", { method: "POST", headers, body }), deps);
}

/** One signed webhook call, and then the work that the route does after its response. */
async function deliver(...events: unknown[]): Promise<void> {
  expect((await call(JSON.stringify({ destination: "Ubot", events }))).status).toBe(200);
  await Promise.all(work.splice(0).map((task) => task()));
}

let count = 0;
let minutesLater = 0; // when the next message is written
/** An event as LINE sends it, with fields that the bot does not know or need. */
function event(type: string, from: string, more: object) {
  count += 1;
  return {
    type,
    mode: "active",
    timestamp: Date.now() + minutesLater * 60_000,
    webhookEventId: `event${count}`,
    deliveryContext: { isRedelivery: false },
    source: { type: "user", userId: from },
    replyToken: `token${count}`,
    ...more,
  };
}
const text = (from: string, words: string, id = `message${count}`) =>
  event("message", from, { message: { type: "text", id, quoteToken: "q", text: words } });
const picture = (from: string) => event("message", from, { message: { type: "image", id: "picture", contentProvider: {} } });
const unsend = (from: string, messageId: string) => event("unsend", from, { replyToken: undefined, unsend: { messageId } });

const said = () => replies.map((r) => r.text);
const words = (locale: "th" | "en", key: MessageKey) => createT(locale)(key, { max: MAX_MESSAGE_LENGTH, ...HELPLINES });
const both = (key: MessageKey) => `${words("th", key)}\n\n${words("en", key)}`;
const saved = async () =>
  (await db.chatMessage.findMany({ orderBy: { seq: "asc" }, select: { role: true, content: true } })).map((m) => `${m.role}: ${m.content}`);
const provider = (reply: ChatProvider["reply"]): ChatProvider => ({ reply });
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

describe("the door", () => {
  const body = JSON.stringify({ destination: "Ubot", events: [text(ALEX, "hello")] });

  it("lets LINE in, answers at once and works afterwards", async () => {
    const response = await call(body);
    expect([response.status, await response.text()]).toEqual([200, ""]);
    expect(replies).toEqual([]); // nothing has happened yet
    await work[0]();
    expect(replies).toHaveLength(1);
  });

  it.each([
    ["no signature", null],
    ["an empty one", ""],
    ["one made with another secret", sign(body, "another secret")],
    ["one of another body", sign(`${body} `)],
    ["a short one", sign(body).slice(0, 20)],
    ["a long one", `${sign(body).replace("=", "")}AAAA`],
    ["something else", "ลายเซ็น"],
  ])("keeps everybody else out: %s", async (_name, signature) => {
    // A header can hold Latin letters only, so the Thai one is sent the way a browser would write it.
    expect((await call(body, signature && encodeURI(signature))).status).toBe(401);
    expect(work).toEqual([]);
  });

  it("notices a changed body", async () => {
    expect((await call(body.replace("hello", "hellO"), sign(body))).status).toBe(401);
    expect(work).toEqual([]);
  });

  it("does not read more than 1 MB, even with a good signature", async () => {
    const padded = (size: number) => '{"events":[]}'.padEnd(size);
    expect((await call(padded(1024 * 1024))).status).toBe(200);
    expect((await call(padded(1024 * 1024 + 1))).status).toBe(413);
  });

  it('accepts the "Verify" button, which sends no events', async () => {
    expect((await call('{"destination":"Ubot","events":[]}')).status).toBe(200);
    expect(work).toEqual([]);
  });

  it("refuses a signed body that is no webhook", async () => {
    for (const bad of ["", "{", "null", "[]", "{}", '{"events":{}}']) expect((await call(bad)).status).toBe(400);
  });

  it.each([
    [{}, "LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN"],
    [{ LINE_CHANNEL_SECRET: SECRET }, "LINE_CHANNEL_ACCESS_TOKEN"],
    // With an empty secret anybody could sign.
    [{ LINE_CHANNEL_SECRET: "", LINE_CHANNEL_ACCESS_TOKEN: TOKEN }, "LINE_CHANNEL_SECRET"],
  ])("is closed while LINE is not set up, and says what is missing", async (env, missing) => {
    const log = quiet();
    deps.env = env;
    expect((await call(body, sign(body, "") || null)).status).toBe(503);
    expect(log.mock.calls).toEqual([["line webhook: not set up, missing:", missing]]);
    expect(work).toEqual([]);
  });
});

describe("events", () => {
  it("skips what it does not know and still handles the rest", async () => {
    await deliver(
      event("somethingNew", ALEX, { data: 1 }),
      event("unfollow", ALEX, { replyToken: undefined }),
      { type: "message" },
      null,
      "text",
      text(ALEX, "hello"),
    );
    expect(replies).toHaveLength(1);
    expect(await db.lineWebhookEvent.count()).toBe(1);
  });

  it("handles an event once, however often and however close together it arrives", async () => {
    const hello = text(ALEX, "hello");
    await Promise.all([deliver(hello), deliver(hello), deliver(hello, hello)]);
    await deliver({ ...hello, deliveryContext: { isRedelivery: true } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await saved()).toHaveLength(2);
  });

  it("does not let one failing event stop the others", async () => {
    const log = quiet();
    deps.getProvider = () => provider(async (turns) => (turns.at(-1)!.content === "bad" ? Promise.reject(new Error("no")) : "fine"));
    await deliver(text(ALEX, "bad"), text(ALEX, "good"), text(SAM, "good"));
    expect(said().sort()).toEqual([words("en", "line.failed"), "fine", "fine"].sort());
    expect(log).toHaveBeenCalled();
  });

  it("stays silent in groups and rooms and keeps nothing of them", async () => {
    for (const source of [{ type: "group", groupId: "G1", userId: ALEX }, { type: "room", roomId: "R1", userId: ALEX }]) {
      await deliver({ ...text(ALEX, "I want to die"), source }, { ...picture(ALEX), source }, { ...unsend(ALEX, "m"), source });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(await db.lineWebhookEvent.count()).toBe(0);
    expect(await saved()).toEqual([]);
  });

  it("does not answer while another service is in charge of the chat", async () => {
    await deliver({ ...text(ALEX, "hello"), mode: "standby", replyToken: undefined });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("forgets events after a week", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * HOUR);
    await db.lineWebhookEvent.createMany({ data: [{ id: "old", createdAt: daysAgo(8) }, { id: "recent", createdAt: daysAgo(6) }] });
    const hello = text(ALEX, "hello");
    await deliver(hello);
    const rows = await db.lineWebhookEvent.findMany({ select: { id: true } });
    expect(rows.map((r) => r.id).sort()).toEqual([hello.webhookEventId, "recent"].sort());
  });
});

describe("a member of the book", () => {
  it("gets an answer in the language of the message, and finds it in the app", async () => {
    await deliver(text(ALEX, "thank you", "m1"));
    await deliver(text(ALEX, "ขอบคุณ", "m2"));
    expect(said()).toEqual(["You're welcome.", "ยินดีเลย"]);
    expect(await saved()).toEqual(["user: thank you", "assistant: You're welcome.", "user: ขอบคุณ", "assistant: ยินดีเลย"]);
    expect(await db.chatMessage.count({ where: { lineMessageId: "m1", session: { user: { lineUserId: ALEX } } } })).toBe(2);
  });

  it("is told that only text can be read", async () => {
    await deliver(picture(ALEX));
    await deliver(text(ALEX, "a".repeat(MAX_MESSAGE_LENGTH + 1)));
    expect(said()).toEqual([both("line.onlyText"), words("en", "line.onlyText")]);
    expect(said()[1]).toContain("2000");
    expect(await saved()).toEqual([]);
  });

  it("is told to slow down", async () => {
    deps.limiter = new MemoryRateLimiter(1, 60_000);
    await deliver(text(ALEX, "hello"));
    await deliver(text(ALEX, "สวัสดี"));
    expect(said()[1]).toBe(words("th", "line.tooFast"));
    expect(await saved()).toHaveLength(2);
  });

  it("is told when the messages of the day to a real AI are used up", async () => {
    [deps.realAi, deps.getProvider] = [true, () => ({ reply: async () => "Hi!" })];
    await db.user.updateMany({ data: { aiNoticeAt: new Date(0) } });
    deps.dailyLimiter = new MemoryRateLimiter(1, 24 * HOUR);
    await deliver(text(ALEX, "hello"));
    await deliver(text(ALEX, "hello again"));
    expect(said()).toEqual(["Hi!", words("en", "errors.chatDaily")]);
  });

  it("is told when the bot or the database does not work", async () => {
    quiet();
    deps.getProvider = () => provider(() => Promise.reject(new Error("no")));
    await deliver(text(ALEX, "hello"));
    deps.db = noDb;
    await deliver(text(ALEX, "สวัสดี"));
    expect(said()).toEqual([words("en", "line.failed"), words("th", "line.failed")]);
  });
});

describe("a stranger", () => {
  it("gets one fixed text, three times an hour at most, and the bot never sees the message", async () => {
    deps.getProvider = vi.fn();
    for (let i = 0; i < 5; i++) await deliver(text(STRANGER, "who are you?"));
    expect(said()).toEqual(Array(3).fill(words("en", "line.stranger")));
    await deliver(picture("Uanother"));
    expect(said().at(-1)).toBe(both("line.stranger"));
    expect(deps.getProvider).not.toHaveBeenCalled();
  });

  it("leaves no trace of who they are or what they wrote", async () => {
    await deliver(text(STRANGER, "my secret"), unsend(STRANGER, "unsent-message"));
    const rows = [await db.lineWebhookEvent.findMany(), await db.rateLimit.findMany(), await db.user.findMany(), await saved()];
    expect(JSON.stringify(rows)).not.toMatch(/Ustranger|my secret|unsent-message/);
  });
});

/** The tables of a client one by one, so that a test can break some of them. */
const tables = ({ user, coupleMember, chatMessage, chatSession, aiMemory }: Db) => ({ user, coupleMember, chatMessage, chatSession, aiMemory });

describe("hello", () => {
  it("says in Thai and English that it is a program and who may read along", async () => {
    await deliver(event("follow", ALEX, { follow: { isUnblocked: false } }), event("follow", STRANGER, {}));
    expect(said()).toEqual([both("line.hello"), both("line.hello")]);
    expect(said()[0]).toMatch(/ไม่ใช่แฟน[^]*คนที่ดูแลบัญชี LINE นี้[^]*not your partner[^]*manages this LINE account/);
  });

  it("also says that messages go to an AI company, when they do", async () => {
    deps.realAi = true;
    await deliver(event("follow", ALEX, {}));
    expect(said()[0]).toMatch(/บริษัท AI[^]*an AI company/);
  });
});

describe("a real AI, switched on later", () => {
  const reply = vi.fn(async () => "Hi.");
  const company = () => JSON.stringify(reply.mock.calls); // all it has ever seen
  const switchOn = () => ([deps.realAi, deps.getProvider] = [true, () => ({ reply })]);
  const isNotice = (words: string | undefined) => expect(words).toMatch(/AI company[^]*have not sent[^]*1323/);

  beforeEach(() => reply.mockClear());

  it("tells everybody once before anything is sent, also who has known the bot for long", async () => {
    await deliver(event("follow", ALEX, {}), text(ALEX, "thanks"));
    switchOn();
    await deliver(text(ALEX, "a secret"));
    expect(reply).not.toHaveBeenCalled();
    isNotice(said().at(-1));
    expect((await saved()).join()).not.toContain("a secret");

    minutesLater = 1;
    await deliver(text(ALEX, "good morning"));
    expect(said().at(-1)).toBe("Hi.");
    expect(company()).not.toMatch(/thanks|a secret/);
    await deliver(text(SAM, "hello")); // each person for themselves
    isNotice(said().at(-1));
  });

  it("does not repeat what the hello has said", async () => {
    switchOn();
    await deliver(event("follow", ALEX, {}));
    minutesLater = 1;
    await deliver(text(ALEX, "good morning"));
    expect(said().at(-1)).toBe("Hi.");
  });

  it("sends none of several messages that were written before the notice could be read", async () => {
    switchOn();
    await Promise.all([deliver(text(ALEX, "one"), text(ALEX, "two")), deliver(text(ALEX, "three"))]);
    await deliver(text(ALEX, "four"));
    const late = text(ALEX, "five"); // written now, delivered by LINE much later
    minutesLater = 1;
    await deliver(late);
    expect(reply).not.toHaveBeenCalled();
    expect(said()).toHaveLength(5);
    said().forEach(isNotice);
    await deliver({ ...text(ALEX, "no time on it"), timestamp: undefined });
    expect(reply).not.toHaveBeenCalled();
    await deliver(text(ALEX, "six"));
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it("does not count a notice that LINE did not take", async () => {
    quiet();
    switchOn();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    await deliver(event("follow", ALEX, {}), text(ALEX, "one"));
    vi.stubGlobal("fetch", vi.fn(lineServer));
    minutesLater = 1;
    await deliver(text(ALEX, "two"));
    expect(reply).not.toHaveBeenCalled();
    isNotice(said()[0]);
  });

  it("still tells somebody whose first message was a cry for help, and keeps that message to itself", async () => {
    switchOn();
    await deliver(text(ALEX, "I want to die"));
    expect(said()[0]).toMatch(/1323[^]*1669/);
    expect(await saved()).toHaveLength(2);
    minutesLater = 1;
    await deliver(text(ALEX, "about my partner"));
    expect(reply).not.toHaveBeenCalled();
    isNotice(said()[1]);
    minutesLater = 2;
    await deliver(text(ALEX, "fine"));
    expect(company()).not.toMatch(/die|partner/);
  });

  it("never passes on a cry for help that was written before the notice could be read, whenever it arrives", async () => {
    switchOn();
    const late = text(ALEX, "my partner hits me"); // written before the notice, delivered by LINE after it
    await deliver(text(ALEX, "hi"));
    await deliver(text(ALEX, "I want to die"));
    minutesLater = 1;
    await deliver(late);
    await deliver(text(ALEX, "good morning"));
    expect(said().at(-1)).toBe("Hi.");
    expect(await saved()).toHaveLength(6);
    expect(company()).not.toMatch(/die|hits/);
    await deliver(text(ALEX, "and good night")); // what they wrote knowingly does go along
    expect(company()).toMatch(/good morning.*and good night/);
  });
});

describe("somebody in danger", () => {
  const cry = "I want to die";
  const isSafetyText = (reply: string | undefined) => expect(reply).toMatch(/1323[^]*1669/);

  it("gets the helplines instead of the bot, and the exchange is kept", async () => {
    deps.getProvider = vi.fn();
    await deliver(text(ALEX, "อยากตาย"));
    isSafetyText(said()[0]);
    expect(said()[0]).toContain("สายด่วนสุขภาพจิต");
    expect(await saved()).toEqual(["user: อยากตาย", `system: ${said()[0]}`]);
    expect(deps.getProvider).not.toHaveBeenCalled();
  });

  it("learns how to remove the chat from LINE too", async () => {
    await deliver(text(ALEX, "he hits me"));
    expect(said()[0]).toContain("delete it in LINE");
  });

  it("gets them over the rate limit, and with a message that is too long for the bot", async () => {
    deps.limiter = new MemoryRateLimiter(0, 60_000);
    await deliver(text(ALEX, "hello"));
    await deliver(text(ALEX, cry));
    await deliver(text(ALEX, `${"so ".repeat(MAX_MESSAGE_LENGTH)} ${cry}`));
    isSafetyText(said()[1]);
    isSafetyText(said()[2]);
  });

  it("gets them as a stranger, also after the bot went silent, and nothing is kept", async () => {
    for (let i = 0; i < 4; i++) await deliver(text(STRANGER, "hello"));
    await deliver(text(STRANGER, cry));
    expect(replies).toHaveLength(4);
    isSafetyText(said()[3]);
    expect(await saved()).toEqual([]);
  });

  it("gets them when only the AI notices, even if the database is gone by then", async () => {
    quiet();
    let gone = false;
    const without = (table: object) =>
      new Proxy(table, { get: (t, key) => (gone ? () => Promise.reject(new Error("down")) : Reflect.get(t, key)) });
    deps.db = { ...tables(db), lineWebhookEvent: without(db.lineWebhookEvent), $transaction: () => Promise.reject(new Error("down")) } as unknown as Db;
    deps.getProvider = () => provider(async () => ((gone = true), "[[SAFETY:SELF_HARM]]"));
    await deliver(text(ALEX, "tonight I say goodbye to everything"));
    expect(said()).toHaveLength(1);
    isSafetyText(said()[0]);
  });

  it("gets them without a database, member or not", async () => {
    quiet();
    deps.db = noDb;
    deps.limiter = deps.strangers = new DbRateLimiter(noDb, "x", 1, HOUR);
    await deliver(text(ALEX, cry), text(STRANGER, cry));
    expect(replies).toHaveLength(2);
    said().forEach(isSafetyText);
  });

  it("does not wait for a database that hangs", async () => {
    deps.db = { lineWebhookEvent: { createMany: () => new Promise(() => {}) } } as unknown as Db;
    void deliver(text(ALEX, cry));
    await vi.waitFor(() => isSafetyText(said()[0]));
  });

  it("can clear the chat as soon as they arrive: nothing comes back when LINE confirms the reply late", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const accepted = await lineServer(url, init);
      await vi.waitFor(async () => expect(await saved()).toHaveLength(2)); // does not wait for LINE
      const { id: userId } = await db.user.findFirstOrThrow({ where: { lineUserId: ALEX } });
      await clearHistoryFor(db, { userId, coupleSpaceId: (await db.coupleMember.findFirstOrThrow({ where: { userId } })).coupleSpaceId });
      return accepted;
    }));
    await deliver(text(ALEX, "he hits me"));
    expect(said()[0]).toContain("1300");
    expect(await saved()).toEqual([]);
  });

  it("gets them once, even if LINE delivers the message twice", async () => {
    quiet(); // LINE refuses the second reply
    const message = text(ALEX, cry);
    await Promise.all([deliver(message), deliver(message)]);
    expect(replies).toHaveLength(1);
    expect(await saved()).toHaveLength(2);
  });
});

describe('"unsend"', () => {
  it("after the answer: deletes the message and its answer, and nothing else", async () => {
    await deliver(text(ALEX, "thanks", "m1"));
    await deliver(text(ALEX, "ขอบคุณ", "m2"));
    await deliver(unsend(ALEX, "m1"));
    expect(await saved()).toEqual(["user: ขอบคุณ", "assistant: ยินดีเลย"]);
  });

  it("before the message: the bot never sees it", async () => {
    deps.getProvider = vi.fn();
    await deliver(unsend(ALEX, "m1"));
    await deliver(text(ALEX, "hello", "m1"));
    expect(deps.getProvider).not.toHaveBeenCalled();
    expect(replies).toEqual([]);
    expect(await saved()).toEqual([]);
  });

  it("while the bot is writing: no answer, and nothing stays", async () => {
    deps.getProvider = () =>
      provider(async () => {
        await deliver(unsend(ALEX, "m1"));
        return "too late";
      });
    await deliver(text(ALEX, "hello", "m1"));
    expect(replies).toEqual([]);
    expect(await saved()).toEqual([]);
  });

  it("just before the message is saved: the marker is there before the delete, so nothing slips through", async () => {
    const afterTheDelete = async ({ args, query }: { args: unknown; query: (args: unknown) => Promise<unknown> }) => {
      const result = await query(args);
      await deliver(text(ALEX, "hello", "m1"));
      return result;
    };
    deps.db = db.$extends({ query: { chatMessage: { deleteMany: afterTheDelete } } } as never) as unknown as Db;
    await deliver(unsend(ALEX, "m1"));
    expect(replies).toEqual([]);
    expect(await saved()).toEqual([]);
  });

  it("at the same moment: nothing stays, whoever is faster", async () => {
    deps.limiter = new MemoryRateLimiter(100, 60_000);
    for (let i = 0; i < 25; i++) {
      await Promise.all([deliver(text(ALEX, "hello", `m${i}`)), deliver(unsend(ALEX, `m${i}`))]);
    }
    expect(await saved()).toEqual([]);
  });

  it("works for a cry for help too, which is still answered", async () => {
    await deliver(unsend(ALEX, "m1"));
    await deliver(text(ALEX, "I want to die", "m1"));
    expect(replies).toHaveLength(1);
    expect(await saved()).toEqual([]);
  });

  it("cannot touch what somebody else wrote", async () => {
    await deliver(text(ALEX, "hello", "m1"));
    await deliver(unsend(SAM, "m1"), unsend(STRANGER, "m1"));
    expect(await saved()).toHaveLength(2);
  });
});

describe("when LINE does not take the reply", () => {
  it("keeps the exchange, so the answer is in the app", async () => {
    quiet();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    await deliver(text(ALEX, "thanks"));
    expect(await saved()).toEqual(["user: thanks", "assistant: You're welcome."]);
  });
});

describe("the log", () => {
  it("never shows a text, a token, a secret or an id, whatever goes wrong", async () => {
    const log: string[] = [];
    for (const method of ["debug", "log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args) => void log.push(format(...args)));
    }
    const everything = () => [
      text(ALEX, "PRIVATE hello"),
      text(ALEX, "PRIVATE I want to die"),
      text(ALEX, `PRIVATE ${"a".repeat(MAX_MESSAGE_LENGTH)}`),
      text(STRANGER, "PRIVATE stranger"),
      picture(ALEX),
      event("follow", ALEX, {}),
      unsend(ALEX, "message1"),
    ];
    const network = [
      lineServer,
      async () => Response.json({ message: "PRIVATE" }, { status: 500 }),
      (_url: string, init: RequestInit) => Promise.reject(new Error(`PRIVATE ${inspect(init)}`)),
    ];
    const bots = [() => new MockProvider(), () => provider((turns) => Promise.reject(new Error(inspect(turns))))];

    for (const answer of network) {
      vi.stubGlobal("fetch", vi.fn(answer));
      for (const database of [db, noDb]) {
        for (const getProvider of bots) {
          Object.assign(deps, { db: database, getProvider });
          await deliver(...everything());
        }
      }
    }
    await call("PRIVATE", "PRIVATE");
    deps.env = { LINE_CHANNEL_SECRET: SECRET };
    await call("PRIVATE");

    expect(log).toContain("line reply: failed: 500"); // so the log was really watched
    expect(log).toContain("line bot: unsend failed: PrismaClientKnownRequestError");
    expect(log).toContain("line webhook: not set up, missing: LINE_CHANNEL_ACCESS_TOKEN");
    for (const secret of ["PRIVATE", SECRET, TOKEN, ALEX, STRANGER, /token\d/, /message\d/]) {
      expect(log.join("\n")).not.toMatch(secret);
    }
  });
});
