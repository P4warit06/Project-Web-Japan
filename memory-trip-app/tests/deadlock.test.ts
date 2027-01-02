// Both people change something at the same moment. Whoever is second waits; nobody gets a "deadlock detected" and an
// error page. When one leaves or deletes the book meanwhile: deadlock-leaving.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { changes, moreChanges, outcome, rounds, second } from "./support/changes";
import { resetDb, testDb } from "./support/db";
import { inLine } from "./support/in-line";

const db = testDb();
afterAll(() => second.$disconnect());

// What is looked up before the lock can be old when the lock is there, and no error says so. So this looks at the code.
it("holding the book is the first thing that every transaction does", () => {
  const files = readdirSync("features", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));
  const firstLines = files.flatMap((file) =>
    [...readFileSync(`features/${file}`, "utf8").matchAll(/\$transaction\(async \(tx\) => \{\s*(.*)/g)].map(([, line]) => `${file}: ${line}`),
  );
  expect(firstLines.length).toBeGreaterThan(40); // it has found them
  expect(firstLines.filter((line) => !/await (holdBook|lockBook|lockChat)\(tx, /.test(line))).toEqual([
    "invite/core.ts: const existing = await tx.coupleSpace.findFirst({ select: { id: true } });", // perhaps there is no book yet
  ]);
});

describe("two people", () => {
  beforeEach(() => resetDb(db));

  it("nobody changes anything while somebody else is at it", async () => {
    const all = Object.entries({ ...changes, ...moreChanges });
    const answers = await rounds(all, async ([name, change], b) => [name, (await inLine(db, b.coupleSpaceId, () => change(b))).waiting]);
    expect(answers).toEqual(all.map(([name]) => [name, 1]));
  });

  // Trying to change what the other has just deleted may fail, but only by saying that it is gone.
  it.each(Object.keys(changes))("one %s, and the other does something else right after", async (name) => {
    const answers = await rounds(Object.entries(changes), async ([other, change], b) => {
      const { results } = await inLine(db, b.coupleSpaceId, () => changes[name](b, db), () => change(b));
      return [other, ...results.map(outcome)];
    });
    expect(answers).toEqual(Object.keys(changes).map((other) => [other, "ok", "ok"]));
  });
});
