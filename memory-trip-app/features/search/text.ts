// Words people type, and how to find them in a text. Pure functions, so that the app and the demo agree.
import type { MemoryDTO, MemorySide } from "@/features/memories/types";
import { cleanText } from "@/lib/clean-text";

export const MAX_QUERY_LENGTH = 100;
export const MAX_WORDS = 6;

/** The spellings of one word that look the same on screen, in lower case. A text with any of them has the word. */
export type Word = string[];

export type Words = {
  /** What was typed, tidied up: for the search box and for links. */
  text: string;
  words: Word[];
  /** Something was left out because it was too long. */
  cut: boolean;
};

// Thai signs above and below a letter. Keyboards store the vowel first and the tone mark after it.
const VOWEL = "[\u0e31\u0e34-\u0e3a\u0e47\u0e4d]";
const TONE = "[\u0e48-\u0e4c]"; // the four tone marks and the "silent" mark
const VOWEL_THEN_TONE = new RegExp(`(${VOWEL})(${TONE})`, "g");
const TONE_THEN_VOWEL = new RegExp(`(${TONE})(${VOWEL})`, "g");
const SARA_AM = "\u0e33";
const TWO_FOR_SARA_AM = ["\u0e4d", "\u0e32"]; // a small circle and "aa": together they look like sara am

/** The one spelling a Thai keyboard makes, whatever was typed or pasted. */
function usualSpelling(word: string): string {
  return cleanText(word)
    .replace(/เเ/g, "แ")
    .replace(TONE_THEN_VOWEL, "$2$1")
    .replace(new RegExp(TWO_FOR_SARA_AM.join(`(${TONE}?)`), "g"), `$1${SARA_AM}`)
    .replace(new RegExp(`${SARA_AM}(${TONE})`, "g"), `$1${SARA_AM}`);
}

/** Texts are stored the way they were typed, so the look-alikes are searched for too. One kind at a time: a
 *  word stored with two kinds of them is too rare to make every search slower for it. */
function spellings(typed: string): Word {
  const usual = usualSpelling(typed);
  const all = [
    usual,
    typed,
    usual.replace(/แ/g, "เเ"),
    usual.replace(new RegExp(`(${TONE}?)${SARA_AM}`, "g"), TWO_FOR_SARA_AM.join("$1")),
    usual.replaceAll(SARA_AM, TWO_FOR_SARA_AM.join("")),
    usual.replace(VOWEL_THEN_TONE, "$2$1"),
  ];
  return [...new Set(all)];
}

export function readWords(raw: string): Words {
  // Control signs have no meaning here, and PostgreSQL refuses one of them (NUL).
  const letters = [...raw.slice(0, 10 * MAX_QUERY_LENGTH).replace(/\p{Cc}/gu, " ").trim()];
  const typed = letters.slice(0, MAX_QUERY_LENGTH).join("").split(/\s+/).filter(usualSpelling);
  // The app shows tags as "#food", so people type them like that.
  const lower = typed.map((word) => word.replace(/^#+(?=.)/u, "").toLowerCase());
  const different = [...new Map(lower.map((word) => [usualSpelling(word), word])).values()];
  return {
    text: typed.join(" "),
    words: different.slice(0, MAX_WORDS).map(spellings),
    cut: letters.length > MAX_QUERY_LENGTH || different.length > MAX_WORDS,
  };
}

/** Is every word somewhere in these texts? The same rule as the SQL in core.ts. */
export function hasWords(texts: (string | null)[], words: Word[]): boolean {
  const all = texts.join("\n").toLowerCase();
  return words.every((word) => word.some((spelling) => all.includes(spelling)));
}

/** Finds any of the words. Signs that belong to the last letter are part of it, or they would lose their place. */
function pattern(words: Word[]): RegExp {
  const longestFirst = words.flat().sort((a, b) => b.length - a.length);
  const escaped = longestFirst.map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
  return new RegExp(`((?:${escaped.join("|")})[\\p{M}ำ]*)`, "giu");
}

/** The text in pieces, to mark the words in it. */
export function splitAtWords(text: string, words: Word[]): { text: string; found: boolean }[] {
  if (words.length === 0) return [{ text, found: false }];
  return text.split(pattern(words)).map((piece, i) => ({ text: piece, found: i % 2 === 1 }));
}

const EXCERPT_LENGTH = 400; // a little more than the four lines that are shown
const FIRST_LINES = 80; // a word this near the start is visible anyway
const LEAD = 40;

/** The part of a long text where the first word is. */
export function excerpt(text: string, words: Word[]): string {
  const at = words.length > 0 ? Math.max(0, text.search(pattern(words))) : 0;
  const before = text.slice(0, at);
  const fromStart = at <= FIRST_LINES && before.split("\n").length <= 3;
  const line = before.slice(-LEAD).split("\n").at(-1) ?? "";
  // From the next space on, or at least not from the middle of a letter.
  const lead = line.slice(line.search(/\s/) + 1).replace(/^[\p{M}\p{Cs}ำ]+/u, "");
  const end = (fromStart ? 0 : at) + EXCERPT_LENGTH;
  const shown = fromStart ? text.slice(0, end) : `…${lead}${text.slice(at, end)}`;
  return end < text.length ? `${shown.replace(/\p{Cs}$/u, "")}…` : shown;
}

/** The part of the description with the word, if the title alone does not show why a trip was found. */
export const foundIn = (title: string, description: string | null, words: Word[]): string | null =>
  description && !hasWords([title], words) ? excerpt(description, words) : null;

/** Of the other side of a memory, the part with the words, if the memory itself does not show why it was found.
 *  Without that, only a heart is left of it. */
export function sidesFound({ title, tripTitle, content, tags, sides }: MemoryDTO, words: Word[]): MemorySide[] {
  const missing = words.filter((word) => !hasWords([title, tripTitle, content, ...tags], [word]));
  return sides.flatMap((side) => {
    const found = missing.filter((word) => hasWords([side.content], [word]));
    if (found.length > 0) return { ...side, content: excerpt(side.content!, found) };
    return side.heart ? { ...side, content: null } : [];
  });
}
