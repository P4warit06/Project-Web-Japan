import "server-only";
import { currentActor } from "@/features/privacy/service";
import { db } from "@/lib/db";
import { bookPeopleFor } from "./core";
import type { BookPeople } from "./types";

/** The people in the signed-in person's book, and who wants to join them. */
export async function getBookPeople(): Promise<BookPeople> {
  const { coupleSpaceId } = await currentActor();
  return bookPeopleFor(db, coupleSpaceId);
}
