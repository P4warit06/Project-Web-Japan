import type { Page } from "@/features/common/types";

/** What a list says about a letter: nothing about its words, not even how many there are. */
export type LetterHead = {
  id: string;
  /** The day it is for, "YYYY-MM-DD". */
  day: string;
  /** That day has come, so it can be opened. */
  isReady: boolean;
  isOpened: boolean;
  /** Written by the person who is looking. */
  isMine: boolean;
  /** The name of the other one. Null: that person has left the book. */
  other: string | null;
};

/** Only for somebody who may read it. */
export type LetterDTO = LetterHead & {
  content: string;
  /** The date where the writer was, "YYYY-MM-DD". */
  writtenOn: string;
};

/** Only its writer can change it, and only as long as somebody is still to open it. */
export const canChange = <L extends LetterHead>(letter: L): letter is L & { other: string } =>
  letter.isMine && !letter.isOpened && letter.other !== null;

export type LetterBox = {
  /** Nobody has opened these yet. The one whose day comes first stands first. */
  forMe: LetterHead[];
  fromMe: LetterHead[];
  /** From both, the latest day first. */
  opened: Page<LetterHead>;
};

export const MAX_LETTER_LENGTH = 10_000;
/** So many letters of one person can wait at the same time. The page shows all of them. */
export const MAX_WAITING = 100;

/** Why nothing was done, as the message for the person. */
export type LetterProblem =
  | "letters.badDay"
  | "letters.full"
  | "letters.noReader"
  | "letters.gone"
  | "letters.wasOpened"
  | "letters.notYet";
