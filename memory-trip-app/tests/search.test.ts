// Search: what is found, what is not, and that nothing of another book ever is.
import { beforeAll, describe, expect, it } from "vitest";
import { searchHref } from "@/features/search/address";
import { MAX_SHOWN, listTagsFor, searchFor } from "@/features/search/core";
import { asksForSomething, readSearch } from "@/features/search/schema";
import { MAX_QUERY_LENGTH, MAX_WORDS, excerpt, hasWords, readWords, splitAtWords } from "@/features/search/text";
import { parseForm } from "@/features/common/form";
import { PAGE_SIZE } from "@/features/common/pagination";
import { createMemoryFor, deleteMemoryFor } from "@/features/memories/core";
import { createMemorySchema } from "@/features/memories/schema";
import { resetDb, seedTwoCouples, testDb } from "./support/db";

// The same words in other letters. Written as numbers, because they look the same in an editor.
const NAM = "\u0e19\u0e49\u0e33"; // "water" as keyboards store it: n, tone, sara am
const NAM_CIRCLE_FIRST = "\u0e19\u0e4d\u0e49\u0e32"; // n, circle, tone, aa
const NAM_TONE_FIRST = "\u0e19\u0e49\u0e4d\u0e32"; // n, tone, circle, aa
const NAM_TONE_LAST = "\u0e19\u0e33\u0e49"; // n, sara am, tone
const THI = "\u0e17\u0e35\u0e48"; // "at": th, vowel, tone
const THI_TONE_FIRST = "\u0e17\u0e48\u0e35";
const MAE = "\u0e41\u0e21\u0e27"; // "cat" with one letter for ae
const MAE_TWO_LETTERS = "\u0e40\u0e40\u0e21\u0e27"; // and with two

describe("the words that were typed", () => {
  const first = (raw: string) => readWords(raw).words.map((word) => word[0]);

  it("splits at spaces of all kinds and keeps each word once", () => {
    expect(first("  Ramen\u3000kyoto\n\tRAMEN ")).toEqual(["ramen", "kyoto"]);
    expect(first("")).toEqual([]);
    expect(first(" \u200b \u0000 ")).toEqual([]);
  });
  it("reads a tag as people see it in the app", () => {
    expect(first("#food # ##")).toEqual(["food", "#"]);
  });
  it("turns look-alikes into the usual spelling", () => {
    for (const typed of [NAM, NAM_CIRCLE_FIRST, NAM_TONE_FIRST, NAM_TONE_LAST, `\u0e19\u200b\u0e49\u0e33`]) expect(first(typed)).toEqual([NAM]);
    expect(first(THI_TONE_FIRST)).toEqual([THI]);
    expect(first(MAE_TWO_LETTERS)).toEqual([MAE]);
    expect(first("cafe\u0301")).toEqual(["caf\u00e9"]);
  });
  it("always searches for exactly what was typed as well", () => {
    for (const typed of [NAM_TONE_LAST, NAM_TONE_FIRST, "a\u200bb"]) expect(readWords(typed).words[0]).toContain(typed);
  });
  it("cuts what is too long, never in the middle of a sign, and says so", () => {
    const long = readWords("😀".repeat(MAX_QUERY_LENGTH + 5));
    expect(long).toMatchObject({ text: "😀".repeat(MAX_QUERY_LENGTH), cut: true });
    expect(readWords("x".repeat(100_000)).text).toHaveLength(MAX_QUERY_LENGTH);
    const many = readWords("a b c d e f g h");
    expect(many.words).toHaveLength(MAX_WORDS);
    expect(many.cut).toBe(true);
    expect(readWords("a b c d e f").cut).toBe(false);
  });
});

describe("the address", () => {
  it("reads what it can and leaves out the rest", () => {
    expect(readSearch({ q: "ramen", tag: "food", mood: "happy", cursor: "abc" })).toMatchObject({
      text: "ramen", tag: "food", mood: "happy", cursor: "abc",
    });
    expect(readSearch({})).toEqual({ text: "", words: [], cut: false, tag: null, mood: null, cursor: null });
    expect(readSearch({ q: ["a", "b"], tag: ["x", "y"], mood: ["sad", "happy"], cursor: ["c", "d"] })).toMatchObject({
      text: "a", tag: "x", mood: "sad", cursor: "c",
    });
    expect(readSearch({ tag: "a\0b", mood: "furious", cursor: "' OR 1=1" })).toMatchObject({ tag: null, mood: null, cursor: null });
    expect(readSearch({ tag: "x".repeat(31), mood: "", cursor: "" })).toMatchObject({ tag: null, mood: null, cursor: null });
  });
  it("knows an empty search", () => {
    expect(asksForSomething(readSearch({ q: " ", tag: "", mood: "" }))).toBe(false);
    expect(asksForSomething(readSearch({ mood: "sad" }))).toBe(true);
  });
  it("survives being written and read again", () => {
    const search = { text: "100% a_b & ราเมง #1", tag: "ร้าน กาแฟ+", mood: "calm" as const };
    const params = Object.fromEntries(new URL(searchHref(search), "http://x").searchParams);
    expect(readSearch(params)).toMatchObject(search);
    expect(searchHref({})).toBe("/search");
  });
});

describe("the piece of text that is shown", () => {
  const words = (q: string) => readWords(q).words;

  it("marks the words with the signs that belong to them", () => {
    expect(splitAtWords("Hot RAMEN, ramen.", words("ramen")).filter((p) => p.found).map((p) => p.text)).toEqual(["RAMEN", "ramen"]);
    expect(splitAtWords(`กิน${NAM}แข็ง`, words("น"))).toEqual([
      { text: "กิ", found: false }, { text: "น", found: true }, { text: "", found: false }, { text: NAM, found: true }, { text: "แข็ง", found: false },
    ]);
    expect(splitAtWords("(a+b)*", words("(a+b)*")).filter((p) => p.found)).toEqual([{ text: "(a+b)*", found: true }]);
    expect(splitAtWords("text", [])).toEqual([{ text: "text", found: false }]);
  });
  it("starts near the word when that is far down", () => {
    const text = `${"ก".repeat(500)} วันนั้นเราไปกินราเมง ${"ข".repeat(900)}`;
    const part = excerpt(text, words("ราเมง"));
    expect(part.startsWith("…วันนั้นเราไปกินราเมง ข")).toBe(true);
    expect(part.endsWith("ข…")).toBe(true);
    expect(part.length).toBeLessThan(450);
  });
  it("leaves short texts, early words and texts without the word as they are", () => {
    expect(excerpt("สั้นๆ ราเมง", words("ราเมง"))).toBe("สั้นๆ ราเมง");
    expect(excerpt("x".repeat(500), words("title"))).toBe(`${"x".repeat(400)}…`);
    expect(excerpt("x".repeat(400), [])).toBe("x".repeat(400));
  });
  it("does not hide the word behind empty lines, and does not cut a letter in two", () => {
    expect(excerpt("a\n\n\n\nramen", words("ramen"))).toBe("…ramen");
    const marks = "\u0e01\u0e34".repeat(60);
    expect(excerpt(`${marks.slice(0, 119)}ramen`, words("ramen"))).toMatch(/^…\u0e01/);
  });
  it("finds in plain texts by the same rule as the database", () => {
    expect(hasWords(["Ramen", null, "เกียวโต"], words("ram เกียว"))).toBe(true);
    expect(hasWords(["Ramen"], words("ramen kyoto"))).toBe(false);
    expect(hasWords(["ab", "cd"], words("bc"))).toBe(false);
  });
});

describe("in the database", () => {
  const db = testDb();
  let seed: Awaited<ReturnType<typeof seedTwoCouples>>;
  let book: string;

  const search = (q: string, more: Record<string, string> = {}, coupleSpaceId = book) => searchFor(db, coupleSpaceId, readSearch({ q, ...more }));
  const memory = (title: string, more: { content?: string; mood?: string; tags?: string[]; happenedAt?: Date; tripId?: string } = {}) =>
    db.memoryEntry.create({
      data: {
        tripId: more.tripId ?? seed.a.trip.id,
        title,
        content: more.content ?? "-",
        mood: more.mood,
        happenedAt: more.happenedAt ?? new Date("2026-01-01"),
        tags: { connectOrCreate: (more.tags ?? []).map((name) => ({ where: { coupleSpaceId_name: { coupleSpaceId: book, name } }, create: { coupleSpaceId: book, name } })) },
      },
    });
  const titles = async (q: string, more?: Record<string, string>) => (await search(q, more)).memories.items.map((m) => m.title).sort();

  beforeAll(async () => {
    await resetDb(db);
    seed = await seedTwoCouples(db);
    book = seed.a.space.id;
    await memory("Thai", { content: "เดินกลับโรงแรมผิดทาง แต่ได้เจอร้านราเมงเล็กๆ ที่มีลุงใจดี", mood: "happy", tags: ["ร้าน กาแฟ", "night"] });
    await memory("Percent 100%", { content: "a_b C:\\new", mood: "sad", tags: ["50%"] });
    await memory("Percent 1000", { content: "axb C:new É Ōsaka Москва" });
    await memory("Water", { content: [NAM_CIRCLE_FIRST, "x", THI_TONE_FIRST, MAE_TWO_LETTERS].join(" ") });
    await memory("Water, usual", { content: [NAM, THI, MAE].join(" ") });
    await db.trip.update({ where: { id: seed.a.trip.id }, data: { title: "Winter in Hokkaido", description: "หิมะแรก" } });
    await db.place.update({ where: { id: seed.a.place.id }, data: { name: "ตลาดนิชิกิ", address: "Kyoto", note: "หอยเชลล์ย่าง" } });
    await db.wish.create({ data: { coupleSpaceId: book, name: "เกาะเทชิมะ", address: "Kagawa 100%", note: "พิพิธภัณฑ์ Art", addedById: seed.a.user.id, hearts: { create: { userId: seed.a.user.id } } } });
    await db.wish.create({ data: { coupleSpaceId: seed.b.space.id, name: "เกาะเทชิมะ place trip memory user" } });
  });

  it("finds a word in the middle of a Thai sentence", async () => {
    expect(await titles("ราเมง")).toEqual(["Thai"]);
    expect(await titles("ร้านราเมงเล็ก")).toEqual(["Thai"]);
  });
  it("needs every word, each of them anywhere: title, text, tags or the name of the trip", async () => {
    expect(await titles("thai ลุง night hokkaido")).toEqual(["Thai"]);
    expect(await titles("thai ลุง night okinawa")).toEqual([]);
    expect(await titles("#night")).toEqual(["Thai"]);
  });
  it("does not find a word that only appears where two texts meet", async () => {
    expect(await titles("thaiเดิน")).toEqual([]);
  });
  it("takes % _ and \\ as ordinary letters", async () => {
    expect(await titles("%")).toEqual(["Percent 100%"]);
    expect(await titles("100%")).toEqual(["Percent 100%"]);
    expect(await titles("a_b")).toEqual(["Percent 100%"]);
    expect(await titles("c:\\new")).toEqual(["Percent 100%"]);
    expect(await titles("\\")).toEqual(["Percent 100%"]);
    expect(await titles("'; DROP TABLE \"Trip\"; --")).toEqual([]);
  });
  it("does not care about upper and lower case, also in other alphabets", async () => {
    expect(await titles("HOKKAIDO percent AXB")).toEqual(["Percent 1000"]);
    for (const word of ["é", "É", "ōsaka", "ŌSAKA", "москва", "МОСКВА"]) expect(await titles(word)).toEqual(["Percent 1000"]);
  });
  it("finds Thai words however they were typed, here and there", async () => {
    for (const typed of [NAM, NAM_CIRCLE_FIRST, NAM_TONE_FIRST, NAM_TONE_LAST, MAE, MAE_TWO_LETTERS, THI, THI_TONE_FIRST]) {
      expect(await titles(`water ${typed}`)).toEqual(["Water", "Water, usual"]);
    }
  });
  it("finds words that were saved with signs that nobody sees", async () => {
    const form = new FormData(); // with what somebody has copied from a website
    const fields = { tripId: seed.a.trip.id, title: "Hid\u200bden", content: "คา\u200bเฟ่\u2060 นั่ง\u00adเล่น Cafe\u0301", happenedAt: "2026-01-01T10:00", tags: "ร้าน\u200bขนม" };
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    const parsed = parseForm(createMemorySchema, form);
    if (!parsed.ok) throw new Error("should be fine");
    const { tripId, newId, ...input } = parsed.data;
    const id = await createMemoryFor(db, { coupleSpaceId: book, userId: seed.a.user.id }, tripId, input, newId);
    for (const typed of ["คาเฟ่", "คา\u200bเฟ่", "นั่งเล่น", "café", "cafe\u0301", "ร้านขนม"]) expect(await titles(typed)).toEqual(["Hidden"]);
    await deleteMemoryFor(db, { coupleSpaceId: book, userId: seed.a.user.id }, id!); // with its tag
  });
  it("shows the description of a trip only where the title does not explain why it was found", async () => {
    expect((await search("หิมะ")).trips.items).toMatchObject([{ description: "หิมะแรก" }]);
    expect((await search("hokkaido")).trips.items).toMatchObject([{ description: null }]);
    expect((await search("hokkaido หิมะ")).trips.items).toMatchObject([{ description: "หิมะแรก" }]);
  });
  it("finds trips by title and description, places by name, address and note", async () => {
    expect((await search("หิมะ")).trips).toMatchObject({ total: 1, items: [{ title: "Winter in Hokkaido", placeCount: 1, memoryCount: 6 }] });
    for (const q of ["นิชิกิ", "kyoto", "หอย kyoto ตลาด"]) {
      expect((await search(q)).places).toMatchObject({ total: 1, items: [{ name: "ตลาดนิชิกิ", tripTitle: "Winter in Hokkaido" }] });
    }
    expect((await search("hokkaido")).places.total).toBe(0);
  });
  it("finds wishes by name, address and note", async () => {
    for (const q of ["เทชิมะ", "kagawa", "100%", "ART เกาะ kagawa"]) {
      expect((await search(q)).wishes).toMatchObject({ total: 1, items: [{ name: "เกาะเทชิมะ", address: "Kagawa 100%", note: "พิพิธภัณฑ์ Art" }] });
    }
    expect((await search("kagawa kyoto")).wishes).toEqual({ total: 0, items: [] });
    expect((await search("เทชิมะ")).places.total).toBe(0);
  });
  it("filters by tag and mood, alone and together with words, and then shows memories only", async () => {
    expect(await titles("", { tag: "night" })).toEqual(["Thai"]);
    expect(await titles("", { mood: "sad" })).toEqual(["Percent 100%"]);
    expect(await titles("percent", { tag: "50%", mood: "sad" })).toEqual(["Percent 100%"]);
    expect(await titles("percent", { tag: "night" })).toEqual([]);
    expect(await titles("", { tag: "nigh" })).toEqual([]);
    const all = await search("hokkaido", { mood: "happy" });
    expect([all.trips.total, all.places.total, all.memories.total]).toEqual([0, 0, 1]);
    expect((await search("เทชิมะ", { mood: "happy" })).wishes.total).toBe(0);
  });
  it("lists the tags of this book only", async () => {
    expect(await listTagsFor(db, book)).toEqual(["50%", "food", "night", "ร้าน กาแฟ"]);
    expect(await listTagsFor(db, seed.b.space.id)).toEqual(["food"]);
  });

  it("finds nothing of another book, whatever is asked", async () => {
    for (const q of ["memory", "trip", "place", "user"]) {
      const found = await search(q);
      const ids = [...found.trips.items, ...found.places.items, ...found.memories.items].map((x) => x.id);
      expect(ids).not.toContain(seed.b.trip.id);
      expect(ids).not.toContain(seed.b.place.id);
      expect(ids).not.toContain(seed.b.memory.id);
      expect(found.wishes.total).toBe(0);
    }
    expect((await search("เกาะเทชิมะ place", {}, seed.b.space.id)).wishes.total).toBe(1);
    // Both books have a tag "food".
    expect((await search("", { tag: "food" })).memories.items.map((m) => m.id)).toEqual([seed.a.memory.id]);
    expect((await search("food")).memories.items.map((m) => m.id)).toEqual([seed.a.memory.id]);
    expect((await search("ราเมง", {}, seed.b.space.id)).memories.total).toBe(0);
    expect((await search("", { tag: "night" }, seed.b.space.id)).memories.total).toBe(0);
  });

  describe("many results", () => {
    beforeAll(async () => {
      const trip = await db.trip.create({ data: { coupleSpaceId: book, title: "Long list" } });
      const same = new Date("2025-05-05");
      await db.memoryEntry.createMany({ data: Array.from({ length: 45 }, (_, i) => ({ tripId: trip.id, title: `Page ${i}`, content: "-", happenedAt: same })) });
      await db.place.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ tripId: trip.id, name: `Page ${i}` })) });
      await db.wish.createMany({ data: Array.from({ length: 13 }, (_, i) => ({ coupleSpaceId: book, name: `Page ${i}`, createdAt: new Date(i) })) });
    });

    it("turns pages without losing or repeating a memory, and keeps the number", async () => {
      const seen: string[] = [];
      let cursor: string | null = "";
      const pages = [];
      while (cursor !== null) {
        const { memories } = await search("page list", { cursor });
        expect(memories.total).toBe(45);
        seen.push(...memories.items.map((m) => m.id));
        pages.push([memories.items.length, memories.isFirstPage]);
        cursor = memories.nextCursor;
      }
      expect(pages).toEqual([[PAGE_SIZE, true], [PAGE_SIZE, false], [5, false]]);
      expect(new Set(seen).size).toBe(45);
    });
    it("starts from the beginning when the cursor makes no sense", async () => {
      const last = await db.memoryEntry.findFirstOrThrow({ where: { title: { startsWith: "Page" } }, orderBy: { id: "asc" } });
      for (const cursor of [seed.b.memory.id, seed.a.memory.id, "nope", last.id]) {
        const { memories } = await search("page list", { cursor });
        expect(memories).toMatchObject({ total: 45, isFirstPage: true });
        expect(memories.items).toHaveLength(PAGE_SIZE);
      }
    });
    it("shows some of the places and wishes, the newest, and says how many there are", async () => {
      const { places, wishes } = await search("page");
      expect([places.total, wishes.total]).toEqual([12, 13]);
      expect(places.items).toHaveLength(MAX_SHOWN);
      expect(wishes.items.map(({ name }) => name)).toEqual(Array.from({ length: MAX_SHOWN }, (_, i) => `Page ${12 - i}`));
    });
  });
});
