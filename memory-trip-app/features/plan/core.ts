// Plan data logic (see places/core.ts for the design notes).
import type { Prisma } from "@/app/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { holdBook } from "@/lib/db-lock";
import { placeSelect, toPlaceDTO } from "@/features/places/core";
import type { PlaceDTO } from "@/features/places/types";
import { isTripDay } from "./days";
import type { PlanItemDTO } from "./types";

export type PlanItemInput = {
  title: string;
  note: string | null;
  /** "YYYY-MM-DD" */
  day: string | null;
  startsAt: number | null;
  placeId: string | null;
};

/** The page shows the whole plan at once, so it has to end somewhere. */
export const MAX_PLAN_ITEMS = 200;

/** Why a line was not saved, as the message for the person. */
export type PlanProblem = "errors.notFound" | "plan.full" | "plan.noSuchDay" | "plan.noSuchPlace";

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

/** What the form can not know: the dates or the places of the trip may have changed since it was opened. */
async function findProblem(
  tx: Prisma.TransactionClient,
  trip: { id: string; startDate: Date | null; endDate: Date | null },
  input: PlanItemInput,
  keptDay: string | null = null,
): Promise<PlanProblem | null> {
  const dates = { startDate: dayOf(trip.startDate), endDate: dayOf(trip.endDate) };
  if (input.day && input.day !== keptDay && !isTripDay(dates, input.day)) return "plan.noSuchDay";
  if (!input.placeId) return null;
  const place = await tx.place.findFirst({ where: { id: input.placeId, tripId: trip.id }, select: { id: true } });
  return place ? null : "plan.noSuchPlace";
}

const toRow = ({ day, ...rest }: PlanItemInput) => ({ ...rest, day: day ? new Date(day) : null });

/** Returns null when it is saved. */
export async function createPlanItemFor(
  db: Db,
  coupleSpaceId: string,
  tripId: string,
  input: PlanItemInput,
): Promise<PlanProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const trip = await tx.trip.findFirst({
      where: { id: tripId, coupleSpaceId },
      select: { id: true, ...datesSelect, _count: { select: { plan: true } } },
    });
    if (!trip) return "errors.notFound";
    if (trip._count.plan >= MAX_PLAN_ITEMS) return "plan.full";
    const problem = await findProblem(tx, trip, input);
    if (!problem) await tx.planItem.create({ data: { ...toRow(input), tripId }, select: { id: true } });
    return problem;
  });
}

/** Returns null when it is saved. A line may keep a day that the trip no longer has. */
export async function updatePlanItemFor(
  db: Db,
  coupleSpaceId: string,
  id: string,
  input: PlanItemInput,
): Promise<PlanProblem | null> {
  return db.$transaction(async (tx) => {
    await holdBook(tx, coupleSpaceId);
    const item = await tx.planItem.findFirst({
      where: { id, trip: { coupleSpaceId } },
      select: { day: true, trip: { select: { id: true, ...datesSelect } } },
    });
    if (!item) return "errors.notFound";
    const problem = await findProblem(tx, item.trip, input, dayOf(item.day));
    if (!problem) await tx.planItem.update({ where: { id }, data: toRow(input), select: { id: true } });
    return problem;
  });
}

/** False if the line is not in this couple space. No audit log: see the comment in schema.prisma. */
export async function deletePlanItemFor(db: Db, coupleSpaceId: string, id: string): Promise<boolean> {
  const { count } = await db.planItem.deleteMany({ where: { id, trip: { coupleSpaceId } } });
  return count > 0;
}
