import "server-only";
import { currentActor } from "@/features/privacy/service";
import { db } from "@/lib/db";
import { getLetterFor, listLettersFor, nextLetterFor } from "./core";
import type { LetterBox, LetterDTO, LetterHead } from "./types";

// A letter belongs to one person, so each of these asks for the person and not only for the book.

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
