// Budget data logic (see places/core.ts for the design notes).
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { areInBook, peopleOf } from "@/features/auth/members";
import { onlyChanges } from "@/features/common/form-values";
import {
  BUDGET_CATEGORIES,
  CURRENCIES,
  MAX_BUDGET_ITEMS,
  MAX_PAYBACKS,
  type BudgetDTO,
  type BudgetItemDTO,
  type BudgetProblem,
  type Currency,
  type PaybackDTO,
} from "./types";

export type BudgetItemInput = Omit<BudgetItemDTO, "id" | "tripId">;
export type PaybackInput = Omit<PaybackDTO, "id">;

const itemSelect = {
  id: true, tripId: true, name: true, category: true, currency: true, planned: true, spent: true, paidById: true, paidForId: true,
} as const;
const paybackSelect = { id: true, fromId: true, currency: true, amount: true } as const;
const oldestFirst = [{ createdAt: "asc" as const }, { id: "asc" as const }];

// Only what zod has let through is in the tables, so these words are always known ones.
const toCurrency = (text: string): Currency => CURRENCIES.find((known) => known === text) ?? "JPY";
const toCategory = (text: string) => BUDGET_CATEGORIES.find((known) => known === text) ?? "other";

/** Null if the trip is not in this couple space. */
export async function getBudgetFor(db: Db, coupleSpaceId: string, tripId: string): Promise<BudgetDTO | null> {
  const [trip, people] = await Promise.all([
    db.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: {
        satangPer100Yen: true,
        budget: { select: itemSelect, orderBy: oldestFirst },
        paybacks: { select: paybackSelect, orderBy: oldestFirst },
      },
    }),
    peopleOf(db, coupleSpaceId),
  ]);
  return trip && {
    items: trip.budget.map((row) => ({ ...row, category: toCategory(row.category), currency: toCurrency(row.currency) })),
    paybacks: trip.paybacks.map((row) => ({ ...row, currency: toCurrency(row.currency) })),
    satangPer100Yen: trip.satangPer100Yen,
    people,
  };
}

/** `newId`: see `createPlaceFor`. */
export async function addBudgetItemFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: BudgetItemInput,
  newId?: string,
): Promise<"added" | BudgetProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId); // also: two people adding at once cannot both take the last place
    const trip = await tx.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { _count: { select: { budget: { where: { id: { not: newId } } } } } },
    });
    if (!trip) return "notFound";
    if (!(await areInBook(tx, coupleSpaceId, [input.paidById, input.paidForId]))) return "noPerson";
    if (trip._count.budget >= MAX_BUDGET_ITEMS) return "full";
    await tx.budgetItem.upsert({
      where: { id: newId ?? "", tripId },
      create: { ...input, id: newId, tripId },
      update: {},
      select: { id: true },
    });
    return "added";
  });
}

/** `was`: see `updatePlaceFor`. */
export async function updateBudgetItemFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: BudgetItemInput,
  was?: BudgetItemInput,
): Promise<"saved" | BudgetProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const item = await tx.budgetItem.findFirst({ where: { id, trip: { coupleSpaceId } }, select: { currency: true } });
    if (!item) return "notFound";
    const changes = onlyChanges(input, was);
    if (!(await areInBook(tx, coupleSpaceId, [changes.paidById, changes.paidForId]))) return "noPerson";
    const { currency, planned, spent } = input;
    // Amounts belong to their currency: a new one next to an old one in another currency would be nonsense.
    const money = item.currency === currency ? {} : { currency, planned, spent };
    await tx.budgetItem.update({ where: { id }, data: { ...changes, ...money }, select: { id: true } });
    return "saved";
  });
}

/** False if the line is not in this couple space. */
export async function deleteBudgetItemFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  const { count } = await db.budgetItem.deleteMany({ where: { id, trip: { coupleSpaceId } } });
  return count > 0;
}

/** `satangPer100Yen` null: no rate any more. False if the trip is not in this couple space. */
export async function setRateFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  satangPer100Yen: number | null,
): Promise<boolean> {
  const { count } = await db.trip.updateMany({ where: { id: tripId, coupleSpaceId }, data: { satangPer100Yen } });
  return count > 0;
}

/** `last`: the newest payback on the page of whoever writes this one (null: none). Is there a newer one by now? Then
 *  both may be writing down the same money. Nothing is written, and they look first. */
export async function addPaybackFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: PaybackInput,
  { newId, last }: { newId?: string; last: string | null },
): Promise<"added" | BudgetProblem> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const trip = await tx.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { paybacks: { select: { id: true }, orderBy: oldestFirst } },
    });
    if (!trip) return "notFound";
    if (newId && trip.paybacks.some(({ id }) => id === newId)) return "added"; // sent again: only the answer was lost
    if ((trip.paybacks.at(-1)?.id ?? null) !== last) return "newer";
    if (trip.paybacks.length >= MAX_PAYBACKS) return "paybacksFull";
    const people = await peopleOf(tx, coupleSpaceId);
    if (people.length < 2 || !people.some(({ id }) => id === input.fromId)) return "noPerson";
    await tx.payback.create({ data: { ...input, id: newId, tripId }, select: { id: true } });
    return "added";
  });
}

/** False if the payback is not in this couple space. */
export async function deletePaybackFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  const { count } = await db.payback.deleteMany({ where: { id, trip: { coupleSpaceId } } });
  return count > 0;
}
