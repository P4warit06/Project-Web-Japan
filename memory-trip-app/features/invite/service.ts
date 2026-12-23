import "server-only";
import { requireMember } from "@/features/auth/dal";
import { db } from "@/lib/db";
import { bookPeopleFor } from "./core";

/** The people in the signed-in person's book, and whether an invite is waiting. */
export async function getBookPeople() {
  const { coupleSpaceId } = await requireMember();
  return bookPeopleFor(db, coupleSpaceId);
}
