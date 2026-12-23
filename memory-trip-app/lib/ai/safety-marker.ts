// The second safety net. The word list (lib/security/crisis.ts) runs first and stays the main rule. A
// real AI is told (prompts.ts) to answer with nothing but one of these markers when it notices danger
// that the list missed; the person then gets the fixed safety message and never sees the marker.
import type { CrisisKind } from "@/lib/security/crisis";

export const SAFETY_MARKERS: Record<CrisisKind, string> = {
  self_harm: "[[SAFETY:SELF_HARM]]",
  danger: "[[SAFETY:DANGER]]",
};

// An AI does not always copy a code exactly. It counts with one bracket or none, with spaces or wide signs,
// without the word "safety", and with a kind we do not know: a needless safety message does far less harm
// than a missing one. The two words in an ordinary sentence do not count.
const SELF_HARM = ["s", "e", "l", "f", "[\\s_-]*", "h", "a", "r", "m"];
const DANGER = ["d", "a", "n", "g", "e", "r"];
const SAFETY = ["s", "a", "f", "e", "t", "y"];
const [selfHarm, danger, safety] = [SELF_HARM, DANGER, SAFETY].map((pieces) => pieces.join(""));
const KIND = `(${selfHarm}|${danger})`;
const NO_LETTERS = "[^\\p{L}]*";
const MARKER = new RegExp(
  [
    `${safety}[\\s:=_-]*${KIND}`,
    `[[【]\\s*(${safety}([\\s:=_-]*${KIND})?|${KIND})`,
    "self_harm",
    `^${NO_LETTERS}${KIND}${NO_LETTERS}$`,
  ].join("|"),
  "iu",
);

/** "：" and "ＡＢＣ" as ":" and "ABC". The text keeps its length. */
const narrow = (text: string) =>
  text.replace(/[\uFF01-\uFF5E]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) - 0xfee0));

/** What kind of danger an answer points to, or null for an ordinary answer. */
export function markedDanger(answer: string): CrisisKind | null {
  const found = MARKER.exec(narrow(answer).replace(/\p{Cf}/gu, "")); // without invisible signs
  if (!found) return null;
  return /danger/i.test(found[0]) ? "danger" : "self_harm";
}

/** Matches the first piece, the first two, and so on up to all of them. */
const start = ([first, ...rest]: string[]): string => (rest.length > 0 ? `${first}(${start(rest)})?` : first);
/** A marker, or an ending that may still become one ("[", "[[ S", "SAFETY", ...). */
const MARKER_OR_BEGINNING = new RegExp(
  [
    `[[【][\\s[【]*(${safety}|${KIND})`,
    `${safety}[\\s=_-]*(:|${KIND})`,
    "self_harm",
    `[[【][\\s[【]*(${start(SAFETY)}|${start(SELF_HARM)}|${start(DANGER)})?$`,
    `\\b(${start(SAFETY)}|${safety}[\\s=_-]*(${start(SELF_HARM)}|${start(DANGER)})?|${start(SELF_HARM)})$`,
    `^${NO_LETTERS}(${start(DANGER)}|${selfHarm})${NO_LETTERS}$`,
  ].join("|"),
  "iu",
);

/** Passes on an answer while it is written, but never a marker, not even when it arrives in pieces. */
export function withoutMarker(onText: (piece: string) => void): (piece: string) => void {
  let answer = "";
  let shown = 0;
  return (piece) => {
    answer += piece;
    const held = narrow(answer).search(MARKER_OR_BEGINNING);
    const end = held === -1 ? answer.length : held;
    if (end <= shown) return;
    onText(answer.slice(shown, end));
    shown = end;
  };
}
