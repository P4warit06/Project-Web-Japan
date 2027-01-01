import "server-only";
import { peopleOf } from "@/features/auth/members";
import type { Person } from "@/features/auth/types";
import { currentActor } from "@/features/privacy/service";
import { db } from "@/lib/db";
import { getLetterFor, listLettersFor, nextLetterFor } from "./core";
import type { LetterBox, LetterDTO, LetterHead } from "./types";

// A letter belongs to one person, so each of these asks for the person and not only for the book.

/** The other one in the book, or null as long as there is nobody. */
export async function getPartner(): Promise<Person | null> {
  const { coupleSpaceId, userId } = await currentActor();
  return (await peopleOf(db, coupleSpaceId)).find(({ id }) => id !== userId) ?? null;
}

export async function listLetters(cursor?: string): Promise<LetterBox> {
  return listLettersFor(db, await currentActor(), cursor);
}

/** For the home page: the letter that waits for this person and whose day comes first. */
export async function getNextLetter(): Promise<LetterHead | null> {
  return nextLetterFor(db, await currentActor());
}

/** Returns null if missing OR not for this person to read (yet). Pages should call notFound(). */
export async function getLetter(id: string): Promise<LetterDTO | null> {
  return getLetterFor(db, await currentActor(), id);
}
