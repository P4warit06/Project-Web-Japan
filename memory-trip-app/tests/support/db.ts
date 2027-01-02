import { createPrismaClient, type Db } from "@/lib/db-client";

let client: Db | undefined;

export function testDb(): Db {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL missing: global setup did not run");
  if (!/test/i.test(new URL(url).pathname)) throw new Error("Refusing to use a non-test database in tests");
  return (client ??= createPrismaClient(url));
}

export async function resetDb(db: Db) {
  // The database deletes no book and no booking that still has pictures.
  await db.$transaction([db.binPhoto.deleteMany(), db.binTicket.deleteMany(), db.ticket.deleteMany()]);
  await db.tag.deleteMany();
  await db.trip.deleteMany();
  await db.coupleSpace.deleteMany();
  await db.user.deleteMany();
  // These belong to nobody, so nothing above takes them along.
  await db.$transaction([db.fileDeletion.deleteMany(), db.lineWebhookEvent.deleteMany(), db.rateLimit.deleteMany()]);
}

/** A book with one person, one trip, one place and one memory. */
export async function seedCouple(db: Db, key: string) {
  const user = await db.user.create({ data: { displayName: `User ${key}` } });
  const space = await db.coupleSpace.create({ data: { name: `Space ${key}`, ownerId: user.id } });
  await db.coupleMember.create({ data: { coupleSpaceId: space.id, userId: user.id, role: "owner" } });
  const trip = await db.trip.create({ data: { coupleSpaceId: space.id, title: `Trip ${key}` } });
  const place = await db.place.create({ data: { tripId: trip.id, name: `Place ${key}` } });
  const memory = await db.memoryEntry.create({
    data: {
      tripId: trip.id,
      title: `Memory ${key}`,
      content: "text",
      happenedAt: new Date("2026-03-01T10:00:00Z"),
      tags: { connectOrCreate: [{ where: { coupleSpaceId_name: { coupleSpaceId: space.id, name: "food" } }, create: { coupleSpaceId: space.id, name: "food" } }] },
    },
  });
  return { user, space, trip, place, memory };
}

/** The person and their book, as the code of the app is told who somebody is. */
export const actorOf = ({ user, space }: { user: { id: string }; space: { id: string } }) => ({ coupleSpaceId: space.id, userId: user.id });

/** Two separate books, so that a test can try to reach from one into the other. */
export async function seedTwoCouples(db: Db) {
  return { a: await seedCouple(db, "A"), b: await seedCouple(db, "B") };
}

/** The second person of a book. */
export async function addPartner(db: Db, coupleSpaceId: string, displayName = "Partner") {
  const user = await db.user.create({ data: { displayName } });
  await db.coupleMember.create({ data: { coupleSpaceId, userId: user.id, role: "partner" } });
  return user;
}
