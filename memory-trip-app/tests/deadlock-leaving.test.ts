// One of them changes something while the other one leaves or deletes the book. Nobody gets a "deadlock detected".
import { afterAll, beforeEach, expect, it } from "vitest";
import { agreeToBookDeletionFor, leaveBookFor, requestBookDeletionFor } from "@/features/privacy/core";
import { changes, outcome, rounds, second } from "./support/changes";
import { resetDb, testDb } from "./support/db";
import { inLine } from "./support/in-line";

const db = testDb();
afterAll(() => second.$disconnect());
beforeEach(() => resetDb(db));

it.each([
  ["leaves", "first"],
  ["leaves", "last"],
  ["agrees to delete the book", "first"],
  ["agrees to delete the book", "last"],
])("Alex %s, and is the %s of the two", async (what, place) => {
  const answers = await rounds(Object.entries(changes), async ([name, change], b) => {
    if (what !== "leaves") await requestBookDeletionFor(db, b.sam);
    const end = () => (what === "leaves" ? leaveBookFor(db, b.alex, { alone: false, deleteMyPhotos: true }) : agreeToBookDeletionFor(db, b.alex));
    const both = [end, () => change(b)];
    const { results } = await inLine(db, b.coupleSpaceId, ...(place === "first" ? both : both.reverse()));
    const [ended, changed] = (place === "first" ? results : results.reverse()).map(outcome);
    return [name, ended, /deadlock|40P01|P2034/i.test(changed) ? changed : "no deadlock"];
  });
  expect(answers).toEqual(Object.keys(changes).map((name) => [name, "ok", "no deadlock"]));
});
