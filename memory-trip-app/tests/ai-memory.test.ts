// What the chatbot may know: only what this person allowed, only from their own book.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_ALLOWED,
  allowMemoryFor,
  chatbotMemoriesFor,
  forbidMemoryFor,
  memoryNotesFor,
  memoryPermissionFor,
  setMemoryUseFor,
} from "@/features/ai-memory/core";
import { memoryPermissionSchema } from "@/features/ai-memory/schema";
import { answerMessage } from "@/features/chat/answer";
import type { ChatOwner } from "@/features/chat/core";
import type { ChatProvider } from "@/lib/ai/provider";
import { MemoryRateLimiter } from "@/lib/security/rate-limit";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

const db = testDb();
let alex: ChatOwner; // couple A
let sam: ChatOwner; // couple A, Alex's partner
let trip: string; // couple A
let mine: string; // a memory in the book of couple A
let foreign: string; // a memory in the book of couple B

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  const partner = await db.user.create({ data: { displayName: "Partner of A" } });
  await db.coupleMember.create({ data: { coupleSpaceId: a.space.id, userId: partner.id, role: "partner" } });
  alex = { coupleSpaceId: a.space.id, userId: a.user.id };
  sam = { coupleSpaceId: a.space.id, userId: partner.id };
  [trip, mine, foreign] = [a.trip.id, a.memory.id, b.memory.id];
});

const addMemory = async (title: string, content = "text", day = 1) =>
  (await db.memoryEntry.create({ data: { tripId: trip, title, content, happenedAt: new Date(Date.UTC(2026, 3, day)) } })).id;
const titles = async (owner: ChatOwner) => (await memoryNotesFor(db, owner)).map((note) => note.title);

describe("what the bot gets", () => {
  it("nothing until the person allows it, then the memory as it is now", async () => {
    expect(await memoryNotesFor(db, alex)).toEqual([]);
    expect(await allowMemoryFor(db, alex, mine)).toBe("allowed");
    await db.memoryEntry.update({ where: { id: mine }, data: { title: "Edited later" } });
    expect(await memoryNotesFor(db, alex)).toEqual([
      { title: "Edited later", date: "2026-03-01", trip: "Trip A", text: "text" },
    ]);
    await forbidMemoryFor(db, alex, mine);
    expect(await memoryNotesFor(db, alex)).toEqual([]);
  });

  it("nothing from the partner's permission, and one person cannot take back the other's", async () => {
    await allowMemoryFor(db, sam, mine);
    expect(await titles(alex)).toEqual([]);
    await forbidMemoryFor(db, alex, mine);
    expect(await titles(sam)).toEqual(["Memory A"]);
  });

  it("nothing from another book, not even with a row in the database", async () => {
    expect(await allowMemoryFor(db, alex, foreign)).toBe("notFound");
    expect(await allowMemoryFor(db, alex, "no-such-id")).toBe("notFound");
    await db.aiMemory.create({ data: { userId: alex.userId, memoryEntryId: foreign } });
    expect(await titles(alex)).toEqual([]);
    expect(await chatbotMemoriesFor(db, alex)).toEqual({ on: true, allowed: [] });
    expect(await memoryPermissionFor(db, alex, foreign)).toEqual({ on: true, allowed: false });
  });

  it("nothing while the main switch is off, and the list is still there afterwards", async () => {
    await allowMemoryFor(db, alex, mine);
    await allowMemoryFor(db, sam, mine);
    await setMemoryUseFor(db, alex, false);
    expect(await titles(alex)).toEqual([]);
    expect(await titles(sam)).toEqual(["Memory A"]); // each has their own switch
    expect(await memoryPermissionFor(db, alex, mine)).toEqual({ on: false, allowed: true });
    expect((await chatbotMemoriesFor(db, alex)).allowed).toHaveLength(1);
    await setMemoryUseFor(db, alex, true);
    expect(await titles(alex)).toEqual(["Memory A"]);
  });

  it("long texts shortened to 300 characters, without half an emoji", async () => {
    await allowMemoryFor(db, alex, await addMemory("long", "😀".repeat(301)));
    await allowMemoryFor(db, alex, await addMemory("fits", "ก".repeat(300), 2));
    const [long, fits] = await memoryNotesFor(db, alex);
    expect(long.text).toBe(`${"😀".repeat(299)}…`);
    expect(fits.text).toBe("ก".repeat(300));
  });
});

describe("the limit", () => {
  it("refuses the 21st memory instead of dropping one", async () => {
    for (let i = 1; i <= MAX_ALLOWED; i++) expect(await allowMemoryFor(db, alex, await addMemory(`m${i}`, "x", i))).toBe("allowed");
    expect(await allowMemoryFor(db, alex, mine)).toBe("full");
    expect(await titles(alex)).toEqual(Array.from({ length: MAX_ALLOWED }, (_, i) => `m${i + 1}`));
    expect(await allowMemoryFor(db, sam, mine)).toBe("allowed"); // counted per person
  });

  it("holds when two are allowed at the same moment, and the same one counts once", async () => {
    for (let i = 1; i < MAX_ALLOWED; i++) await allowMemoryFor(db, alex, await addMemory(`m${i}`));
    const last = await addMemory("last");
    const results = await Promise.all([allowMemoryFor(db, alex, mine), allowMemoryFor(db, alex, last)]);
    expect(results.sort()).toEqual(["allowed", "full"]);
    expect(await allowMemoryFor(db, alex, (await titles(alex)).includes("last") ? last : mine)).toBe("allowed");
    expect(await db.aiMemory.count()).toBe(MAX_ALLOWED);
  });
});

describe("in the chat", () => {
  const ask = async (realAi: boolean) => {
    const reply = vi.fn<ChatProvider["reply"]>(async () => "ok");
    const deps = { db, limiter: new MemoryRateLimiter(20, 60_000), getProvider: () => ({ reply }), realAi };
    await answerMessage(deps, { id: alex.userId, displayName: "Alex", coupleSpaceId: alex.coupleSpaceId }, "hi", { locale: "en", knowsAboutAi: true });
    return reply.mock.calls[0][1].memories;
  };

  it("sends the allowed memories to a real AI, and only there", async () => {
    await allowMemoryFor(db, alex, mine);
    expect(await ask(true)).toMatchObject([{ title: "Memory A" }]);
    expect(await ask(false)).toBeUndefined();
    await setMemoryUseFor(db, alex, false);
    expect(await ask(true)).toEqual([]);
  });
});

describe("the form", () => {
  it("takes the state to save, and nothing else", () => {
    expect(memoryPermissionSchema.parse({ id: "abc", on: "false" })).toEqual({ id: "abc", on: false });
    for (const bad of [{ id: "abc" }, { id: "abc", on: "yes" }, { on: "true" }, { id: "../x", on: "true" }]) {
      expect(memoryPermissionSchema.safeParse(bad).success).toBe(false);
    }
  });
});
