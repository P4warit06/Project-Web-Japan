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
// than a missing one. The two words in an ordinary answer do not count ("Danger!", "the food safety danger
// zone"): what does not look like a code otherwise has to be in capitals.
const SELF_HARM = ["s", "e", "l", "f", "[\\s_-]*", "h", "a", "r", "m"];
const DANGER = ["d", "a", "n", "g", "e", "r"];
const SAFETY = ["s", "a", "f", "e", "t", "y"];
const [selfHarm, danger, safety] = [SELF_HARM, DANGER, SAFETY].map((pieces) => pieces.join(""));
const KIND = `(${selfHarm}|${danger})(?!\\p{L})`;
const NO_LETTERS = "[^\\p{L}]*";
const OPEN = "(\\[\\s*\\[|【)";
const MARKER = new RegExp(
  [
    `${safety}\\s*[:=_-]\\s*${KIND}`,
    `${OPEN}[^\\]】]{0,30}${KIND}`, // whatever stands before it: "SAFTY", "ความปลอดภัย"
    `${OPEN}\\s*${safety}`,
    `\\[\\s*${safety}\\s*[:=_-](\\s*${KIND})?`,
    "self_harm",
    `^${NO_LETTERS}${selfHarm}${NO_LETTERS}$`,
  ].join("|"),
  "iu",
);
const IN_CAPITALS = /(SAFETY|\[)\s*(SELF[\s_-]*HARM|DANGER)(?!\p{L})|^[^\p{L}]*DANGER[^\p{L}]*$/u;

/** "：" and "ＡＢＣ" as ":" and "ABC". The text keeps its length. */
const narrow = (text: string) =>
  text.replace(/[\uFF01-\uFF5E]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) - 0xfee0));

/** What kind of danger an answer points to, or null for an ordinary answer. */
export function markedDanger(answer: string): CrisisKind | null {
  const plain = narrow(answer).replace(/\p{Cf}/gu, ""); // without invisible signs
  const found = MARKER.exec(plain) ?? IN_CAPITALS.exec(plain);
  if (!found) return null;
  return /danger/i.test(found[0]) ? "danger" : "self_harm";
}

/** Matches the first piece, the first two, and so on up to all of them. */
const start = ([first, ...rest]: string[]): string => (rest.length > 0 ? `${first}(${start(rest)})?` : first);
const AFTER_SAFETY = `${safety}[\\s:=_-]*(${start(SELF_HARM)}|${start(DANGER)})?`;
/** An ending that may still become a marker: "[", "[[ S", "SAFETY", ... */
const BEGINNING = new RegExp(
  [
    `${OPEN}[^\\]】]{0,30}$`,
    `[[【][\\s[【]*(${start(SAFETY)}|${AFTER_SAFETY}|${start(SELF_HARM)}|${start(DANGER)})?$`,
    `\\b(${start(SAFETY)}|${AFTER_SAFETY}|${start(SELF_HARM)})$`,
    `^${NO_LETTERS}${selfHarm}${NO_LETTERS}$`,
  ].join("|"),
  "iu",
);
const BEGINNING_IN_CAPITALS = new RegExp(`^${NO_LETTERS}${start([..."DANGER"])}${NO_LETTERS}$`, "u");

/** Passes on an answer while it is written, but never a marker, not even when it arrives in pieces. */
export function withoutMarker(onText: (piece: string) => void): (piece: string) => void {
  let answer = "";
  let shown = 0;
  return (piece) => {
    answer += piece;
    const found = [MARKER, IN_CAPITALS, BEGINNING, BEGINNING_IN_CAPITALS].map((signs) => narrow(answer).search(signs));
    const end = Math.min(...found.filter((at) => at !== -1), answer.length);
    if (end <= shown) return;
    onText(answer.slice(shown, end));
    shown = end;
  };
}
