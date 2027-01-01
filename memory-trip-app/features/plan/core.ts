// Plan data logic (see places/core.ts for the design notes).
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { onlyChanges } from "@/features/common/form-values";
import { placeSelect, toPlaceDTO } from "@/features/places/core";
import type { PlaceDTO } from "@/features/places/types";
import { takeWish } from "@/features/wishes/core";
import { isTripDay } from "./days";
import { MAX_PLAN_ITEMS, type PlanItemDTO, type PlanItemInput, type PlanProblem } from "./types";

const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

const oldestFirst = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.PlanItemOrderByWithRelationInput[];

const planItemSelect = {
  id: true,
  tripId: true,
  day: true,
  startsAt: true,
  title: true,
  note: true,
  place: { select: { id: true, name: true, address: true, latitude: true, longitude: true } },
} as const;

/** The lines in the order they were added, and the places a line can choose from. Null if the trip is not in
 *  this couple space. */
export async function getPlanFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
): Promise<{ items: PlanItemDTO[]; places: PlaceDTO[] } | null> {
  const trip = await db.trip.findFirst({
    where: { id: tripId, coupleSpaceId },
    select: {
      plan: { select: planItemSelect, orderBy: oldestFirst },
      places: { select: placeSelect, orderBy: oldestFirst },
    },
  });
  return trip && { items: trip.plan.map((item) => ({ ...item, day: dayOf(item.day) })), places: trip.places.map(toPlaceDTO) };
}

const datesSelect = { startDate: true, endDate: true } as const;

/** What the form can not know: the dates or the places of the trip may have changed since it was opened. A line can
 *  also name a wish. If nothing else is wrong, that wish becomes a place of the trip here. */
async function findProblem(
  tx: Prisma.TransactionClient,
  coupleSpaceId: string,
  trip: { id: string; startDate: Date | null; endDate: Date | null },
  input: Partial<PlanItemInput>,
  keptDay: string | null = null,
): Promise<PlanProblem | null> {
  const dates = { startDate: dayOf(trip.startDate), endDate: dayOf(trip.endDate) };
  if (input.day && input.day !== keptDay && !isTripDay(dates, input.day)) return "plan.noSuchDay";
  if (!input.placeId) return null;
  const isPlace = await tx.place.findFirst({ where: { id: input.placeId, tripId: trip.id }, select: { id: true } });
  return isPlace || (await takeWish(tx, coupleSpaceId, input.placeId, trip.id)) ? null : "plan.noSuchPlace";
}

const toDate = (day: string | null) => day && new Date(day);

/** Returns null when it is saved. `newId`: see `createPlaceFor`. */
export async function createPlanItemFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: PlanItemInput,
  newId?: string,
): Promise<PlanProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const trip = await tx.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { id: true, ...datesSelect, _count: { select: { plan: { where: { id: { not: newId } } } } } },
    });
    if (!trip) return "errors.notFound";
    if (trip._count.plan >= MAX_PLAN_ITEMS) return "plan.full";
    const problem = await findProblem(tx, coupleSpaceId, trip, input);
    if (problem) return problem;
    await tx.planItem.upsert({
      where: { id: newId ?? "", tripId },
      create: { ...input, day: toDate(input.day), id: newId, tripId },
      update: {},
      select: { id: true },
    });
    return null;
  });
}

/** Returns null when it is saved. A line may keep a day that the trip no longer has. `was`: see `updatePlaceFor`. */
export async function updatePlanItemFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: PlanItemInput,
  was?: PlanItemInput,
): Promise<PlanProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const item = await tx.planItem.findFirst({
      where: { id, trip: { coupleSpaceId } },
      select: { day: true, trip: { select: { id: true, ...datesSelect } } },
    });
    if (!item) return "errors.notFound";
    const { day, ...changes } = onlyChanges(input, was);
    const problem = await findProblem(tx, coupleSpaceId, item.trip, { day, ...changes }, dayOf(item.day));
    if (problem) return problem;
    await tx.planItem.update({
      where: { id },
      data: { ...changes, day: day === undefined ? undefined : toDate(day) },
      select: { id: true },
    });
    return null;
  });
}

/** False if the line is not in this couple space. No audit log: see the comment in schema.prisma. */
export async function deletePlanItemFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  const { count } = await db.planItem.deleteMany({ where: { id, trip: { coupleSpaceId } } });
  return count > 0;
}
