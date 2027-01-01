// Letters for later: who sees what, and when. Before the day, the words must not reach the one they are for, by any way.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { memoryNotesFor } from "@/features/ai-memory/core";
import type { Actor } from "@/features/audit/core";
import { getTripBookFor } from "@/features/book/core";
import { listMessagesFor, recentTurnsFor } from "@/features/chat/core";
import { getDashboardFor } from "@/features/dashboard/core";
import { addDays, addYears } from "@/features/dashboard/days";
import { createLetterFor, deleteLetterFor, getLetterFor, listLettersFor, nextLetterFor, openLetterFor, updateLetterFor } from "@/features/letters/core";
import { daysToChoose } from "@/features/letters/days";
import { createLetterSchema, updateLetterSchema } from "@/features/letters/schema";
import { MAX_LETTER_LENGTH, MAX_WAITING } from "@/features/letters/types";
import { parseForm } from "@/features/common/form";
import { PAGE_SIZE } from "@/features/common/pagination";
import { readTripToSaveFor } from "@/features/offline/core";
import { leaveBookFor } from "@/features/privacy/core";
import { readBookFor } from "@/features/privacy/export-data";
import { searchFor } from "@/features/search/core";
import { readSearch } from "@/features/search/schema";
import { createPrismaClient } from "@/lib/db-client";
import { startOfDay, todayIn } from "@/lib/time-zone";
import { addPartner, resetDb, seedTwoCouples, testDb } from "./support/db";

const db = testDb();
const second = createPrismaClient(process.env.TEST_DATABASE_URL!); // the other phone
afterAll(() => second.$disconnect());

let alex: Actor;
let sam: Actor;
let stranger: Actor;
let tripId: string;

beforeEach(async () => {
  await resetDb(db);
  const { a, b } = await seedTwoCouples(db);
  const coupleSpaceId = a.space.id;
  tripId = a.trip.id;
  alex = { coupleSpaceId, userId: a.user.id };
  sam = { coupleSpaceId, userId: (await addPartner(db, coupleSpaceId, "Sam")).id };
  stranger = { coupleSpaceId: b.space.id, userId: b.user.id };
});

const WORDS = "I hid the ring in the blue suitcase.";
const NOW = new Date("2027-01-01T05:00:00Z"); // noon in Bangkok
const DAY = "2027-02-14";
const BEGINS = new Date("2027-02-13T17:00:00Z"); // midnight in Bangkok
const before = new Date(BEGINS.getTime() - 1);
const bangkok = { timeZone: "Asia/Bangkok", now: NOW };

/** Alex writes to Sam, in Bangkok, on New Year's Day. */
async function write({ day = DAY, content = WORDS, by = alex, to = sam, where = bangkok, newId = undefined as string | undefined } = {}) {
  const result = await createLetterFor(db, by, to.userId, { day, content }, where, newId);
  if ("problem" in result) throw new Error(result.problem);
  return result.id;
}
const stored = (id: string) => db.letter.findUnique({ where: { id } });

describe("the day it opens", () => {
  it.each([
    ["Asia/Bangkok", DAY, "2027-02-13T17:00:00Z"],
    ["Asia/Kathmandu", DAY, "2027-02-13T18:15:00Z"],
    ["Pacific/Kiritimati", DAY, "2027-02-13T10:00:00Z"], // the first place on earth where a day begins
    ["Etc/GMT+12", DAY, "2027-02-14T12:00:00Z"], // and the last one
    ["America/New_York", "2027-07-04", "2027-07-04T04:00:00Z"],
    ["America/New_York", "2027-12-24", "2027-12-24T05:00:00Z"],
    ["America/Havana", "2027-03-14", "2027-03-14T05:00:00Z"], // summer time starts at midnight, so the day starts at 01:00
  ])("begins at midnight in %s", (zone, day, moment) => {
    expect(startOfDay(day, zone)).toEqual(new Date(moment));
  });

  it("is the first minute of that date, in every time zone, in summer and in winter", () => {
    for (const day of ["2027-01-15", "2031-07-15"]) {
      for (const zone of Intl.supportedValuesOf("timeZone")) {
        const start = startOfDay(day, zone);
        expect([zone, todayIn(zone, start), todayIn(zone, new Date(start.getTime() - 1))]).toEqual([zone, day, addDays(day, -1)]);
      }
    }
  }, 20_000);

  it("is from tomorrow to ten years ahead, where the writer is", async () => {
    expect(daysToChoose("2027-01-01")).toEqual({ first: "2027-01-02", last: "2037-01-01" });
    expect(daysToChoose("2028-02-29").last).toBe("2038-03-01");
    const refused = { problem: "letters.badDay" };
    for (const day of ["2026-12-31", "2027-01-01", "2037-01-02"]) {
      expect(await createLetterFor(db, alex, sam.userId, { day, content: WORDS }, bangkok)).toEqual(refused);
    }
    for (const day of ["2027-01-02", "2037-01-01"]) await write({ day });
    // At the same moment it is still the last day of 2026 in Honolulu.
    const honolulu = { timeZone: "Pacific/Honolulu", now: NOW };
    const id = await write({ day: "2027-01-01", where: honolulu });
    expect(await stored(id)).toMatchObject({ writtenOn: new Date("2026-12-31"), opensOn: new Date("2027-01-01"), opensAt: new Date("2027-01-01T10:00:00Z") });
    expect(await createLetterFor(db, alex, sam.userId, { day: "2037-01-01", content: WORDS }, honolulu)).toEqual(refused);
  });

  it("comes from a date field and nothing else", () => {
    const parse = (fields: Record<string, string>) => {
      const form = new FormData();
      for (const [key, value] of Object.entries({ to: "x", day: DAY, content: WORDS, ...fields })) form.set(key, value);
      const result = parseForm(createLetterSchema, form);
      return result.ok ? "ok" : result.state.fieldErrors;
    };
    expect(parse({})).toBe("ok");
    expect(parse({ day: "" })).toEqual({ day: "errors.required" });
    for (const day of ["2027-02-30", "14/02/2027", "2027-02-14T10:00", "2027-2-14"]) expect(parse({ day })).toEqual({ day: "errors.invalid" });
    expect(parse({ content: "  \n" })).toEqual({ content: "errors.required" });
    expect(parse({ content: "x".repeat(MAX_LETTER_LENGTH) })).toBe("ok");
    expect(parse({ content: "x".repeat(MAX_LETTER_LENGTH + 1) })).toEqual({ content: "errors.tooLong" });
    expect(parse({ to: "../x" })).toEqual({ to: "errors.invalid" });
  });
});

describe("writing", () => {
  it("goes to the partner and keeps what was written", async () => {
    const id = await write({ content: "สวัสดีปีใหม่\n\nรักนะ" });
    expect(await getLetterFor(db, alex, id, NOW)).toMatchObject({
      id, day: DAY, isReady: false, isOpened: false, isMine: true, other: "Sam", content: "สวัสดีปีใหม่\n\nรักนะ", writtenOn: "2027-01-01",
    });
  });

  it("writes it only once when it is sent again", async () => {
    const newId = crypto.randomUUID();
    expect([await write({ newId }), await write({ newId })]).toEqual([newId, newId]);
    expect(await db.letter.count()).toBe(1);
    // The same id from somebody else is not "sent again".
    await expect(write({ by: sam, to: alex, content: "Mine", newId })).rejects.toThrow();
    expect(await db.letter.findMany()).toEqual([expect.objectContaining({ authorId: alex.userId, content: WORDS })]);
  });

  it("only to the partner: not to oneself, not to a stranger, not to somebody who has left or joined since", async () => {
    const to = (who: Actor) => createLetterFor(db, alex, who.userId, { day: DAY, content: WORDS }, bangkok);
    const refused = { problem: "letters.noReader" };
    expect(await to(alex)).toEqual(refused);
    expect(await to(stranger)).toEqual(refused);
    await leaveBookFor(db, sam, { alone: false, deleteMyPhotos: false });
    await addPartner(db, alex.coupleSpaceId, "Kim");
    expect(await to(sam)).toEqual(refused); // the page was open since Sam was in the book
    expect(await db.letter.count()).toBe(0);
  });

  it("ends at a hundred that wait, and goes on when one is opened or taken back", async () => {
    const row = { coupleSpaceId: alex.coupleSpaceId, authorId: alex.userId, recipientId: sam.userId, content: WORDS, writtenOn: NOW, opensOn: new Date(DAY), opensAt: BEGINS };
    await db.letter.createMany({ data: Array.from({ length: MAX_WAITING - 1 }, () => row) });
    const newId = crypto.randomUUID();
    const last = await write({ newId });
    const more = () => createLetterFor(db, alex, sam.userId, { day: DAY, content: WORDS }, bangkok);
    expect(await more()).toEqual({ problem: "letters.full" });
    expect(await write({ newId })).toBe(newId); // the hundredth, sent again after a lost answer
    await write({ by: sam, to: alex }); // the other one has a hundred of their own
    await openLetterFor(db, sam, last, BEGINS);
    expect(await more()).toHaveProperty("id");
    expect(await more()).toEqual({ problem: "letters.full" });
  });
});

describe("before its day", () => {
  it("the other one sees that it waits, from whom and for which day, and nothing else", async () => {
    const id = await write();
    const head = { id, day: DAY, isReady: false, isOpened: false, isMine: false, other: "User A" };
    expect(await nextLetterFor(db, sam, before)).toEqual(head);
    expect(await listLettersFor(db, sam, undefined, before)).toEqual({ forMe: [head], fromMe: [], opened: { items: [], nextCursor: null } });
    expect(await getLetterFor(db, sam, id, before)).toBeNull();
  });

  it("cannot be opened one moment too early, and its words stay away also on the day until it is opened", async () => {
    const id = await write();
    expect(await openLetterFor(db, sam, id, before)).toBe("letters.notYet");
    expect((await stored(id))!.openedAt).toBeNull();
    expect(await nextLetterFor(db, sam, BEGINS)).toMatchObject({ isReady: true });
    expect(await getLetterFor(db, sam, id, BEGINS)).toBeNull();
    expect(JSON.stringify([await nextLetterFor(db, sam, BEGINS), await listLettersFor(db, sam, undefined, BEGINS)])).not.toContain("suitcase");
    expect(await openLetterFor(db, sam, id, BEGINS)).toBeNull();
    expect(await getLetterFor(db, sam, id, BEGINS)).toMatchObject({ content: WORDS, isOpened: true, isMine: false, other: "User A" });
  });

  it("SECURITY: no other part of the app reads its words, and nobody's log or chatbot ever does", async () => {
    const id = await write();
    const { coupleSpaceId } = sam;
    const shared = async () => JSON.stringify(await Promise.all([
      getDashboardFor(db, coupleSpaceId, DAY),
      searchFor(db, coupleSpaceId, readSearch({ q: "suitcase" })),
      getTripBookFor(db, coupleSpaceId, tripId),
      readTripToSaveFor(db, coupleSpaceId, tripId),
      db.auditLog.findMany(),
      ...[alex, sam].flatMap((who) => [listMessagesFor(db, who), recentTurnsFor(db, who, 20, true), memoryNotesFor(db, who)]),
    ]));
    const download = async (who: Actor) => JSON.stringify(await readBookFor(db, who));
    expect(await shared()).not.toContain("suitcase");
    expect(await download(alex)).toContain("suitcase"); // whoever wrote it takes it along
    expect(await download(sam)).not.toContain("suitcase");
    await openLetterFor(db, sam, id, BEGINS);
    expect(await shared()).not.toContain("suitcase");
    expect(await download(sam)).toContain("suitcase");
  });

  it("SECURITY: the database itself refuses an opening that comes too early", async () => {
    const id = await write();
    const openedAt = (at: Date) => db.letter.update({ where: { id }, data: { openedAt: at } });
    await expect(openedAt(before)).rejects.toThrow(/Letter_openedAt_check/);
    await expect(openedAt(BEGINS)).resolves.toBeTruthy();
    await expect(db.letter.update({ where: { id }, data: { opensAt: new Date(BEGINS.getTime() + 1) } })).rejects.toThrow(/Letter_openedAt_check/);
  });

  it("SECURITY: nobody but the one it is for can open it", async () => {
    const id = await write();
    for (const other of [alex, stranger, { ...stranger, coupleSpaceId: alex.coupleSpaceId }, { ...sam, coupleSpaceId: stranger.coupleSpaceId }]) {
      expect(await openLetterFor(db, other, id, BEGINS)).toBe("letters.gone");
    }
    expect(await openLetterFor(db, sam, "no-such-letter", BEGINS)).toBe("letters.gone");
    expect((await stored(id))!.openedAt).toBeNull();
  });
});

describe("whose it is", () => {
  const input = { day: "2027-03-01", content: "changed" };

  it("until it is opened: the writer changes it or takes it back, the other one can do neither", async () => {
    const id = await write();
    expect(await updateLetterFor(db, sam, id, input, bangkok)).toBe("letters.gone");
    expect(await deleteLetterFor(db, sam, id)).toBe(true); // nothing of theirs is there, and nothing was deleted
    expect(await stored(id)).toMatchObject({ content: WORDS });

    expect(await updateLetterFor(db, alex, id, input, { ...bangkok, timeZone: "Asia/Tokyo" })).toBeNull();
    expect(await stored(id)).toMatchObject({ content: "changed", opensOn: new Date("2027-03-01"), opensAt: new Date("2027-02-28T15:00:00Z"), openedAt: null });
    expect(await deleteLetterFor(db, alex, id)).toBe(true);
    expect(await stored(id)).toBeNull();
    expect(await openLetterFor(db, sam, id, BEGINS)).toBe("letters.gone");
  });

  it("once it is opened: nobody changes it, the writer still reads it, and only the other one can delete it", async () => {
    const id = await write();
    await openLetterFor(db, sam, id, BEGINS);
    const later = new Date(BEGINS.getTime() + 60_000);
    expect(await openLetterFor(db, sam, id, later)).toBeNull(); // a second tap changes nothing
    expect((await stored(id))!.openedAt).toEqual(BEGINS);
    expect(await updateLetterFor(db, alex, id, input, bangkok)).toBe("letters.wasOpened");
    expect(await updateLetterFor(db, sam, id, input, bangkok)).toBe("letters.gone");
    expect(await deleteLetterFor(db, alex, id)).toBe(false);
    expect(await getLetterFor(db, alex, id)).toMatchObject({ content: WORDS, isOpened: true, isMine: true, other: "Sam" });
    expect(await deleteLetterFor(db, sam, id)).toBe(true);
    expect([await getLetterFor(db, alex, id), await stored(id)]).toEqual([null, null]);
  });

  it("SECURITY: a stranger finds nothing, whatever id they have", async () => {
    const [waits, opened] = [await write(), await write()];
    await openLetterFor(db, sam, opened, BEGINS);
    for (const other of [stranger, { ...stranger, coupleSpaceId: alex.coupleSpaceId }, { ...alex, coupleSpaceId: stranger.coupleSpaceId }, { ...sam, coupleSpaceId: stranger.coupleSpaceId }]) {
      for (const id of [waits, opened]) {
        expect(await getLetterFor(db, other, id, BEGINS)).toBeNull();
        expect(await updateLetterFor(db, other, id, input, bangkok)).toBe("letters.gone");
        await deleteLetterFor(db, other, id);
      }
      expect(await listLettersFor(db, other, undefined, BEGINS)).toEqual({ forMe: [], fromMe: [], opened: { items: [], nextCursor: null } });
      expect((await listLettersFor(db, other, opened, BEGINS)).opened.items).toEqual([]);
      expect(await nextLetterFor(db, other, BEGINS)).toBeNull();
    }
    expect(await db.letter.count({ where: { content: WORDS } })).toBe(2);
  });
});

describe("changing it", () => {
  it("writes only what was changed, and keeps the moment while the day stays", async () => {
    const id = await write();
    const was = { day: DAY, content: WORDS };
    const inTokyo = { ...bangkok, timeZone: "Asia/Tokyo" };
    // Two tabs of one person: one changes the day, the other the words.
    expect(await updateLetterFor(db, alex, id, { ...was, day: "2027-05-05" }, bangkok, was)).toBeNull();
    expect(await updateLetterFor(db, alex, id, { ...was, content: "new words" }, inTokyo, was)).toBeNull();
    expect(await stored(id)).toMatchObject({ content: "new words", opensOn: new Date("2027-05-05"), opensAt: new Date("2027-05-04T17:00:00Z") });
  });

  it("also on its day, as long as nobody has opened it, and can only be moved to a day that is still to come", async () => {
    const id = await write();
    const onTheDay = { ...bangkok, now: new Date(BEGINS.getTime() + 3_600_000) };
    expect(await updateLetterFor(db, alex, id, { day: DAY, content: "better words" }, onTheDay)).toBeNull();
    expect(await stored(id)).toMatchObject({ content: "better words", opensAt: BEGINS });
    for (const day of ["2027-02-13", addDays(addYears(DAY, 10), 1)]) {
      expect(await updateLetterFor(db, alex, id, { day, content: "x" }, onTheDay)).toBe("letters.badDay");
    }
    expect(await updateLetterFor(db, alex, id, { day: "2027-02-15", content: "x" }, onTheDay)).toBeNull();
    expect(await openLetterFor(db, sam, id, onTheDay.now)).toBe("letters.notYet"); // Sam still has the page that said "open"
  });

  it("reads the hidden field with the rules of the form", () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ id: "x", day: DAY, content: "new", was: JSON.stringify({ day: DAY, content: "old" }) })) form.set(key, value);
    expect(parseForm(updateLetterSchema, form)).toMatchObject({ ok: true, data: { was: { day: DAY, content: "old" } } });
  });
});

describe("the lists", () => {
  it("show what waits with the next day first, and what was opened with the latest day first, page by page", async () => {
    const days = Array.from({ length: PAGE_SIZE + 3 }, (_, i) => addDays("2027-02-01", i));
    const all = { alex: [] as string[], sam: [] as string[] };
    for (const day of days) {
      all.alex.push(await write({ day }));
      all.sam.push(await write({ day, by: sam, to: alex }));
    }
    const late = new Date("2028-01-01");
    const box = await listLettersFor(db, sam, undefined, NOW);
    expect(box.forMe.map(({ id }) => id)).toEqual(all.alex);
    expect(box.fromMe.map(({ id }) => id)).toEqual(all.sam);
    expect((await nextLetterFor(db, sam, NOW))!.id).toBe(all.alex[0]);

    for (const id of all.alex) await openLetterFor(db, sam, id, late);
    await openLetterFor(db, alex, all.sam[0], late); // the earliest day of all: last in the list
    const first = await listLettersFor(db, sam, undefined, late);
    expect([first.forMe.length, first.fromMe.length]).toEqual([0, days.length - 1]);
    const next = await listLettersFor(db, sam, first.opened.nextCursor!, late);
    expect([next.forMe, next.fromMe, next.opened.nextCursor]).toEqual([[], [], null]);
    const opened = [...first.opened.items, ...next.opened.items];
    expect(first.opened.items).toHaveLength(PAGE_SIZE);
    expect(opened.map(({ day }) => day)).toEqual([...days.toReversed(), days[0]]);
    expect(new Set(opened.map(({ id }) => id))).toEqual(new Set([...all.alex, all.sam[0]]));
    expect(opened.find(({ id }) => id === all.sam[0])).toMatchObject({ isMine: true, other: "User A" });
    expect(await listLettersFor(db, sam, all.sam[1], late)).toEqual({ forMe: [], fromMe: [], opened: { items: [], nextCursor: null } }); // not an opened one
  });
});

describe("at the same moment", () => {
  const ROUNDS = 12;
  const both = <T, U>(one: Promise<T>, other: Promise<U>) => Promise.all([one, other]);

  it("one opens it and the other takes it back: it is either read or gone, never both", async () => {
    const ends = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const id = await write();
      const open = () => openLetterFor(second, sam, id, BEGINS);
      const takeBack = () => deleteLetterFor(db, alex, id);
      const [problem, isGone] = round % 2 ? await both(open(), takeBack()) : (await both(takeBack(), open())).toReversed() as [string | null, boolean];
      const letter = await stored(id);
      if (problem === null) expect([isGone, letter?.content]).toEqual([false, WORDS]);
      else expect([problem, isGone, letter]).toEqual(["letters.gone", true, null]);
      ends.add(String(problem));
    }
    expect(ends.size).toBe(2); // both have come first at some time, or this has tested nothing
  });

  it("one opens it and the other changes it: whoever read it has read what stays", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await write();
      const [, changed] = await both(openLetterFor(second, sam, id, BEGINS), updateLetterFor(db, alex, id, { day: DAY, content: "changed" }, bangkok));
      expect(await getLetterFor(db, sam, id)).toMatchObject({ content: changed === null ? "changed" : WORDS, isOpened: true });
      if (changed) expect(changed).toBe("letters.wasOpened");
    }
  });
});

describe("when somebody leaves", () => {
  const STAYS = { alone: false, deleteMyPhotos: false };

  /** One letter of each kind, all for the same day. */
  async function four() {
    const letters = {
      waitsForSam: await write({ content: "to Sam, waits" }),
      openedBySam: await write({ content: "to Sam, opened" }),
      waitsForAlex: await write({ content: "to Alex, waits", by: sam, to: alex }),
      openedByAlex: await write({ content: "to Alex, opened", by: sam, to: alex }),
    };
    await openLetterFor(db, sam, letters.openedBySam, BEGINS);
    await openLetterFor(db, alex, letters.openedByAlex, BEGINS);
    return letters;
  }
  const left = async () => (await db.letter.findMany({ orderBy: { content: "asc" }, select: { content: true } })).map(({ content }) => content);

  it("their letters that nobody has opened never arrive, and those they got go with them", async () => {
    const { waitsForSam, openedByAlex } = await four();
    expect(await leaveBookFor(db, sam, STAYS)).toBe("left");
    expect(await left()).toEqual(["to Alex, opened", "to Sam, waits"]);

    const now = new Date("2027-03-01");
    expect(await listLettersFor(db, alex, undefined, now)).toEqual({
      forMe: [],
      fromMe: [{ id: waitsForSam, day: DAY, isReady: true, isOpened: false, isMine: true, other: null }],
      opened: { items: [{ id: openedByAlex, day: DAY, isReady: true, isOpened: true, isMine: false, other: null }], nextCursor: null },
    });
    expect(await getLetterFor(db, alex, openedByAlex)).toMatchObject({ content: "to Alex, opened", other: null });
  });

  it("a letter to them never opens for somebody new: only its writer can read it and delete it", async () => {
    const { waitsForSam, openedByAlex } = await four();
    await leaveBookFor(db, sam, STAYS);
    const kim = { coupleSpaceId: alex.coupleSpaceId, userId: (await addPartner(db, alex.coupleSpaceId, "Kim")).id };
    const now = new Date("2030-01-01");
    for (const id of [waitsForSam, openedByAlex]) {
      expect(await openLetterFor(db, kim, id, now)).toBe("letters.gone");
      expect(await getLetterFor(db, kim, id, now)).toBeNull();
      await deleteLetterFor(db, kim, id);
    }
    expect(await listLettersFor(db, kim, undefined, now)).toEqual({ forMe: [], fromMe: [], opened: { items: [], nextCursor: null } });
    expect(await nextLetterFor(db, kim, now)).toBeNull();
    expect(await updateLetterFor(db, alex, waitsForSam, { day: "2027-06-01", content: "x" }, bangkok)).toBe("letters.noReader");
    expect(await getLetterFor(db, alex, waitsForSam, now)).toMatchObject({ content: "to Sam, waits", other: null });
    expect(await deleteLetterFor(db, alex, waitsForSam)).toBe(true);
    expect(await left()).toEqual(["to Alex, opened"]);
  });

  it("the last one takes everything along", async () => {
    await four();
    await leaveBookFor(db, sam, STAYS);
    expect(await leaveBookFor(db, alex, { ...STAYS, alone: true })).toBe("book-deleted");
    expect(await left()).toEqual([]);
  });
});
