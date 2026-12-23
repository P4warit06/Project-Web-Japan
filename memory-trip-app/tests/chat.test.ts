// The chat: storage, privacy and the POST route, through the real handler with injected parts.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/features/auth/dal";
import { answerMessage } from "@/features/chat/answer";
import { clearHistoryFor, clearsFor, listMessagesFor, recentTurnsFor, saveExchangeFor, type ChatOwner } from "@/features/chat/core";
import { handleSendMessage, type ChatHttpDeps } from "@/features/chat/http";
import { readLines } from "@/features/chat/lines";
import { MAX_MESSAGE_LENGTH, type ChatLine, type ChatMessageDTO } from "@/features/chat/types";
import { PAGE_SIZE } from "@/features/common/pagination";
import { MockProvider } from "@/lib/ai/mock";
import type { ChatProvider } from "@/lib/ai/provider";
import { SAFETY_MARKERS } from "@/lib/ai/safety-marker";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { parseChat } from "../demo/src/chat-store";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const db = testDb();
let alex: ChatOwner; // couple A
let sam: ChatOwner; // couple A, Alex's partner
let other: ChatOwner; // couple B

beforeEach(async () => {
  await resetDb(db);
  const s = await seedTwoCouples(db);
  const partner = await db.user.create({ data: { displayName: "Partner of A" } });
  await db.coupleMember.create({ data: { coupleSpaceId: s.a.space.id, userId: partner.id, role: "partner" } });
  alex = { coupleSpaceId: s.a.space.id, userId: s.a.user.id };
  sam = { coupleSpaceId: s.a.space.id, userId: partner.id };
  other = { coupleSpaceId: s.b.space.id, userId: s.b.user.id };
});

const save = async (owner: ChatOwner, text: string) =>
  (await saveExchangeFor(db, owner, text, { role: "assistant", content: `re: ${text}` }, { clears: await clearsFor(db, owner), forAi: false }))!;
/** What the page gets: the response, line by line. */
async function linesOf(res: Response): Promise<ChatLine[]> {
  const lines: ChatLine[] = [];
  await readLines(res.body!, (line) => lines.push(line));
  return lines;
}
/** The saved message and its answer: the last line of a response that went well. */
async function exchangeOf(res: Response): Promise<ChatMessageDTO[]> {
  const end = (await linesOf(res)).at(-1);
  if (!end || !("ok" in end) || !end.ok) throw new Error(`no answer: ${JSON.stringify(end)}`);
  return end.messages;
}
const texts = async (owner: ChatOwner) => (await listMessagesFor(db, owner)).items.map((m) => m.content);

describe("chat storage", () => {
  it("keeps the conversation in order", async () => {
    await save(alex, "one");
    await save(alex, "two");
    expect(await texts(alex)).toEqual(["one", "re: one", "two", "re: two"]);
    expect(await recentTurnsFor(db, alex, 3, false)).toEqual([
      { role: "assistant", content: "re: one" },
      { role: "user", content: "two" },
      { role: "assistant", content: "re: two" },
    ]);
  });

  it("uses one chat per person, even when the first messages arrive together", async () => {
    for (let round = 0; round < 10; round++) {
      await db.chatSession.deleteMany();
      await Promise.all(["a", "b", "c", "d"].map((x) => save(alex, x)));
      expect(await db.chatSession.count({ where: { userId: alex.userId } })).toBe(1);
      const all = await texts(alex);
      expect(all).toHaveLength(8);
      for (let i = 0; i < 8; i += 2) expect(all[i + 1]).toBe(`re: ${all[i]}`); // every answer follows its message
    }
  });

  it("pages backwards from the newest message", async () => {
    for (let i = 0; i < PAGE_SIZE / 2 + 2; i++) await save(alex, `m${i}`);
    const newest = await listMessagesFor(db, alex);
    expect(newest.items).toHaveLength(PAGE_SIZE);
    expect(newest.items.at(-1)!.content).toBe(`re: m${PAGE_SIZE / 2 + 1}`);
    const older = await listMessagesFor(db, alex, newest.nextCursor!);
    expect(older.items.map((m) => m.content)).toEqual(["m0", "re: m0", "m1", "re: m1"]);
    expect(older.nextCursor).toBeNull();
  });
});

describe("chat privacy", () => {
  it("hides the chat from the partner and from other couples", async () => {
    const [mine] = await save(alex, "secret");
    for (const who of [sam, other]) {
      expect(await texts(who)).toEqual([]);
      expect(await recentTurnsFor(db, who, 10, false)).toEqual([]);
      expect(await listMessagesFor(db, who, mine.id)).toEqual({ items: [], nextCursor: null });
    }
    // The right person with the wrong couple gets nothing either.
    expect(await texts({ coupleSpaceId: other.coupleSpaceId, userId: alex.userId })).toEqual([]);
  });

  it("clears only your own messages, and really deletes them", async () => {
    await save(alex, "mine");
    await save(sam, "partner's");
    expect(await clearHistoryFor(db, sam)).toBe(2);
    expect(await texts(alex)).toEqual(["mine", "re: mine"]);
    expect(await clearHistoryFor(db, alex)).toBe(2);
    expect(await db.chatMessage.count()).toBe(0);
  });

  it("goes away with the person or the couple", async () => {
    await save(alex, "x");
    await save(other, "y");
    await db.user.delete({ where: { id: alex.userId } });
    await db.coupleSpace.delete({ where: { id: other.coupleSpaceId } });
    expect(await db.chatMessage.count()).toBe(0);
  });
});

describe("POST /api/chat/messages", () => {
  let user: CurrentUser | null;
  let deps: ChatHttpDeps;
  let work: Promise<void>[]; // what the server goes on with after it has answered

  beforeEach(() => {
    work = [];
    user = { id: alex.userId, displayName: "Alex", coupleSpaceId: alex.coupleSpaceId };
    deps = {
      getUser: async () => user,
      getLocale: async () => "en",
      getProvider: () => new MockProvider(),
      realAi: false,
      db,
      limiter: new MemoryRateLimiter(20, 60_000),
      keepAlive: (promise) => void work.push(promise),
    };
  });

  type Opts = { origin?: string | null; type?: string; length?: string | null };
  function post(body: unknown, o: Opts = {}) {
    const raw = typeof body === "string" ? body : JSON.stringify(body);
    const headers = new Headers({ host: "app.test", "content-type": o.type ?? "application/json" });
    if (o.origin !== null) headers.set("origin", o.origin ?? "http://app.test");
    if (o.length !== null) headers.set("content-length", o.length ?? String(Buffer.byteLength(raw)));
    return handleSendMessage(new Request("http://app.test/api/chat/messages", { method: "POST", headers, body: raw }), deps);
  }
  const broken: ChatProvider = { reply: () => Promise.reject(new Error("provider is down")) };

  it("saves the message and the answer, trimmed, and returns both", async () => {
    const res = await post({ content: "  hello  " });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await exchangeOf(res)).map((m) => [m.role, m.content])).toEqual([
      ["user", "hello"],
      ["assistant", "Hello, Alex. How was today?"],
    ]);
    expect(await texts(alex)).toEqual(["hello", "Hello, Alex. How was today?"]);
  });

  it("gives the bot the recent conversation, but only this person's", async () => {
    await save(alex, "earlier");
    await save(sam, "partner's secret");
    const reply = vi.fn(async () => "ok");
    deps.getProvider = () => ({ reply });
    await post({ content: "now" });
    expect(reply.mock.calls[0]).toEqual([
      [
        { role: "user", content: "earlier" },
        { role: "assistant", content: "re: earlier" },
        { role: "user", content: "now" },
      ],
      { locale: "en", displayName: "Alex", onText: expect.any(Function) },
    ]);
  });

  it("403 without an Origin header or from another site (CSRF)", async () => {
    expect((await post({ content: "hi" }, { origin: null })).status).toBe(403);
    expect((await post({ content: "hi" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(await db.chatMessage.count()).toBe(0);
  });

  it("401 when signed out", async () => {
    user = null;
    const res = await post({ content: "hi" });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("errors.signedOut");
  });

  it("refuses wrong formats and sizes", async () => {
    expect((await post("content=hi", { type: "application/x-www-form-urlencoded" })).status).toBe(415);
    expect((await post({ content: "hi" }, { length: null })).status).toBe(411);
    expect((await post({ content: "hi" }, { length: "20000" })).status).toBe(413);
    expect((await post("{not json")).status).toBe(400);
    for (const bad of [{}, { content: "" }, { content: "   " }, { content: 5 }, { content: ["hi"] }, null]) {
      expect((await post(bad)).status).toBe(400);
    }
    const long = await post({ content: "x".repeat(MAX_MESSAGE_LENGTH + 1) });
    expect([long.status, (await long.json()).error]).toEqual([400, "errors.tooLong"]);
    expect(await db.chatMessage.count()).toBe(0);
  });

  it("accepts the longest message in Thai (three bytes per letter)", async () => {
    expect((await post({ content: "ก".repeat(MAX_MESSAGE_LENGTH) })).status).toBe(200);
  });

  it("429 after too many messages, for that person only", async () => {
    deps.limiter = new MemoryRateLimiter(1, 60_000);
    expect((await post({ content: "one" })).status).toBe(200);
    const res = await post({ content: "two" });
    expect([res.status, (await res.json()).error]).toEqual([429, "errors.chatTooFast"]);
    user = { id: sam.userId, displayName: "Sam", coupleSpaceId: sam.coupleSpaceId };
    expect((await post({ content: "three" })).status).toBe(200);
  });

  it("saves nothing and logs no message text when the bot fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    deps.getProvider = () => broken;
    const res = await post({ content: "my private words" });
    expect([res.status, (await res.json()).error]).toEqual([500, "errors.botFailed"]);
    expect(await db.chatMessage.count()).toBe(0);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private words");
    log.mockRestore();
  });

  describe("while the answer is being written", () => {
    /** A bot that writes these pieces, waits, and then returns `end` (or all of the pieces). */
    const writing = (pieces: string[], end?: () => Promise<string>): ChatProvider => ({
      reply: async (_turns, { onText }) => {
        for (const piece of pieces) onText?.(piece);
        return end ? end() : pieces.join("");
      },
    });

    it("sends each piece, then the saved messages", async () => {
      deps.getProvider = () => writing(["Good ", "ดีจัง"]);
      const res = await post({ content: "hi" });
      expect(res.headers.get("content-type")).toMatch(/^application\/x-ndjson/);
      const lines = await linesOf(res);
      expect(lines.slice(0, 2)).toEqual([{ text: "Good " }, { text: "ดีจัง" }]);
      expect(lines[2]).toMatchObject({ ok: true, messages: [{ content: "hi" }, { content: "Good ดีจัง" }] });
    });

    it("answers before the end is known", async () => {
      const end = Promise.withResolvers<string>();
      deps.getProvider = () => writing(["Go"], () => end.promise);
      const res = await post({ content: "hi" }); // would hang here if it waited
      end.resolve("Good");
      expect((await exchangeOf(res))[1].content).toBe("Good");
    });

    it("says so when it breaks off after the first words, and saves nothing", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      deps.getProvider = () => writing(["Go"], () => Promise.reject(new Error("broken")));
      expect(await linesOf(await post({ content: "hi" }))).toEqual([
        { text: "Go" },
        { ok: false, error: "errors.botFailed", status: 500 },
      ]);
      expect(await db.chatMessage.count()).toBe(0);
      log.mockRestore();
    });

    it("still saves the answer when the person closes the page in the middle", async () => {
      const end = Promise.withResolvers<string>();
      deps.getProvider = () => writing(["Go"], () => end.promise);
      const res = await post({ content: "hi" });
      await res.body!.cancel();
      end.resolve("Good");
      await Promise.all(work);
      expect(await texts(alex)).toEqual(["hi", "Good"]);
    });

    it("saves nothing when the chat is cleared in the middle, not even in a brand-new chat", async () => {
      for (const before of [[], ["earlier"]]) {
        for (const words of before) await save(alex, words);
        const end = Promise.withResolvers<string>();
        deps.getProvider = () => writing(["Go"], () => end.promise);
        const res = await post({ content: "I want to leave him" });
        await clearHistoryFor(db, alex);
        end.resolve("Good");
        await linesOf(res);
        await Promise.all(work);
        expect(await texts(alex)).toEqual([]);
        deps.getProvider = () => writing(["ok"]);
        await exchangeOf(await post({ content: "later" })); // the next one is kept again
        expect(await texts(alex)).toEqual(["later", "ok"]);
        await clearHistoryFor(db, alex);
      }
    });

    it("sends the company nothing that was written before the person knew about it", async () => {
      const seen = vi.fn(async () => "ok");
      const use = (realAi: boolean) => {
        deps.realAi = realAi;
        deps.getProvider = () => (realAi ? { reply: seen } : writing(["simple"]));
      };
      const sent = () => (seen.mock.lastCall as unknown as [{ content: string }[]])[0].map((turn) => turn.content);
      const say = async (content: string) => void (await exchangeOf(await post({ content, realAi: deps.realAi })));

      use(false);
      await say("only for the simple program");
      use(true);
      await say("one");
      expect(sent()).toEqual(["one"]);
      await say("two");
      expect(sent()).toEqual(["one", "ok", "two"]);
      for (const words of ["also only for the simple program", "I want to die, only the simple program may know"]) {
        use(false); // switched off, and on again
        await say(words);
        use(true);
        await say("three");
        const knowingly = sent();
        expect(knowingly.slice(0, 4)).toEqual(["one", "ok", "two", "ok"]); // the company had these already
        expect(knowingly.at(-1)).toBe("three");
        expect(knowingly.join()).not.toMatch(/simple/);
      }
    });

    it("sends nothing from a page that was opened before the real AI was switched on", async () => {
      deps.realAi = true;
      deps.getProvider = vi.fn();
      const res = await post({ content: "private" }); // that page does not say where messages go now
      expect([res.status, (await res.json()).error]).toEqual([409, "errors.aiFirst"]);
      expect(deps.getProvider).not.toHaveBeenCalled();
      expect(await db.chatMessage.count()).toBe(0);
      expect((await exchangeOf(await post({ content: "I want to die" })))[1].role).toBe("system"); // help comes all the same
      // Another page has told them by now. What was written on this one still stays here.
      const seen = vi.fn(async () => "ok");
      deps.getProvider = () => ({ reply: seen });
      await exchangeOf(await post({ content: "hello", realAi: true }));
      expect(JSON.stringify(seen.mock.calls)).not.toContain("die");
    });

    it("shows the safety message, and never the marker, when the AI notices danger", async () => {
      const marker = SAFETY_MARKERS.self_harm;
      deps.getProvider = () => writing([...marker]);
      const res = await post({ content: "ขอไม่อยู่ตรงนี้แล้ว" });
      const lines = await linesOf(res);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ ok: true, messages: [{ role: "user" }, { role: "system" }] });
      expect((await texts(alex))[1]).toMatch(/สายด่วนสุขภาพจิต: 1323/);
    });

    it("shows that safety message even when it cannot be saved", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      deps.db = { chatMessage: db.chatMessage, chatSession: db.chatSession, user: db.user, $transaction: () => Promise.reject(new Error("down")) } as unknown as typeof db;
      deps.getProvider = () => writing([SAFETY_MARKERS.danger]);
      const [, reply] = await exchangeOf(await post({ content: "he took my keys" }));
      expect([reply.role, reply.content.includes("191")]).toEqual(["system", true]);
      log.mockRestore();
    });

    it("counts messages per day only for an AI that costs money, and never stops the safety message", async () => {
      deps.dailyLimiter = new MemoryRateLimiter(1, 60_000);
      deps.getProvider = () => writing(["ok"]);
      for (const content of ["a", "b"]) expect((await post({ content })).status).toBe(200);

      deps.realAi = true;
      expect((await post({ content: "c", realAi: true })).status).toBe(200);
      const res = await post({ content: "d", realAi: true });
      expect([res.status, (await res.json()).error]).toEqual([429, "errors.chatDaily"]);
      expect((await exchangeOf(await post({ content: "I want to die" })))[1].role).toBe("system");
      user = { id: sam.userId, displayName: "Sam", coupleSpaceId: sam.coupleSpaceId };
      expect((await post({ content: "e", realAi: true })).status).toBe(200);
    });
  });

  describe("safety message", () => {
    const expectSafety = async (res: Response) => {
      expect(res.ok).toBe(true);
      const messages = await exchangeOf(res);
      expect(messages[1].role).toBe("system");
      expect(messages[1].content).toContain("1323");
    };

    it("replaces the bot, in the language of the message, and is kept in the history", async () => {
      const getProvider = vi.fn();
      deps.getProvider = getProvider;
      const res = await post({ content: "อยากตาย" });
      expect(getProvider).not.toHaveBeenCalled();
      await expectSafety(res);
      expect((await texts(alex))[1]).toMatch(/สายด่วนสุขภาพจิต: 1323/);
    });

    it("comes even when the AI is not set up", async () => {
      deps.getProvider = () => {
        throw new Error("AI_PROVIDER is not supported");
      };
      await expectSafety(await post({ content: "I want to die" }));
    });

    it("comes even over the rate limit", async () => {
      deps.limiter = new MemoryRateLimiter(0, 60_000);
      await post({ content: "hi" }); // the first call opens the window
      expect((await post({ content: "hi" })).status).toBe(429);
      await expectSafety(await post({ content: "I want to die" }));
    });

    it("comes even when it cannot be saved", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      deps.db = { $transaction: () => Promise.reject(new Error("I want to die")) } as unknown as typeof db;
      await expectSafety(await post({ content: "I want to die" }));
      expect(JSON.stringify(log.mock.calls)).not.toContain("want to die");
      log.mockRestore();
    });
  });
});

describe("readLines", () => {
  const streamOf = (...chunks: Uint8Array[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });

  it("puts lines and Thai letters together again, wherever they were cut", async () => {
    const lines: ChatLine[] = [{ text: "ดีจัง\n😀" }, { text: "b" }];
    const bytes = new TextEncoder().encode(lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
    for (const size of [1, 2, 7, bytes.length]) {
      const chunks = Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => bytes.slice(i * size, (i + 1) * size));
      const got: ChatLine[] = [];
      await readLines(streamOf(...chunks), (line) => got.push(line));
      expect(got).toEqual(lines);
    }
  });
});

describe("answerMessage, as the LINE bot uses it", () => {
  const person = () => ({ id: alex.userId, displayName: "Alex", coupleSpaceId: alex.coupleSpaceId });
  const deps = () => ({ db, limiter: new MemoryRateLimiter(20, 60_000), getProvider: () => new MockProvider(), realAi: false });
  const knowsAboutAi = false;

  it("marks the message and its answer with LINE's id, so both can be deleted together", async () => {
    for (const [text, id] of [["hello", "L1"], ["อยากตาย", "L2"]]) {
      expect(await answerMessage(deps(), person(), text, { locale: "th", knowsAboutAi, lineMessageId: id })).toMatchObject({ ok: true, saved: true });
    }
    const rows = await db.chatMessage.findMany({ orderBy: { seq: "asc" }, select: { role: true, lineMessageId: true } });
    expect(rows.map((r) => `${r.role} ${r.lineMessageId}`)).toEqual(["user L1", "assistant L1", "user L2", "system L2"]);
  });

  it("does not bring a cry for help back when the chat is cleared before it is saved", async () => {
    const limiter = { allow: async () => (await clearHistoryFor(db, alex), true) };
    const answer = await answerMessage({ ...deps(), limiter }, person(), "he will kill me", { locale: "en", knowsAboutAi });
    expect(answer).toMatchObject({ ok: true, saved: false, messages: [{ role: "user" }, { role: "system" }] });
    expect(await texts(alex)).toEqual([]);
  });

  it("tells a person in danger how to remove the chat from LINE, not only from the app", async () => {
    const answer = await answerMessage(deps(), person(), "he will kill me", { locale: "en", knowsAboutAi, lineMessageId: "L3" });
    expect(answer.ok && answer.messages[1].content).toContain("delete it in LINE");
  });

  it("answers a cry for help even when the limiter and the database are down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = () => Promise.reject(new Error("no database"));
    const broken = { ...deps(), limiter: { allow: down }, db: { $transaction: down } as unknown as typeof db };
    const answer = await answerMessage(broken, person(), "I want to die", { locale: "en", knowsAboutAi });
    expect(answer).toMatchObject({ ok: true, saved: false, messages: [{ role: "user" }, { role: "system" }] });
    expect(await answerMessage(broken, person(), "hello", { locale: "en", knowsAboutAi })).toEqual({ ok: false, reason: "failed" });
    log.mockRestore();
  });
});

describe("demo chat storage", () => {
  it("reads back good data and starts empty from anything else", () => {
    const good = [{ id: "1", role: "user", content: "hi", createdAt: "2030-01-01T00:00:00.000Z" }];
    expect(parseChat(JSON.stringify(good))).toEqual(good);
    for (const bad of [null, "", "{", "{}", "[1]", "[null]", JSON.stringify([{ ...good[0], role: "admin" }])]) {
      expect(parseChat(bad)).toEqual([]);
    }
  });
});
