// The second safety net. The word list (lib/security/crisis.ts) runs first and stays the main rule. A
// real AI is told (prompts.ts) to answer with nothing but one of these markers when it notices danger
// that the list missed; the person then gets the fixed safety message and never sees the marker.
import type { CrisisKind } from "@/lib/security/crisis";

export const SAFETY_MARKERS: Record<CrisisKind, string> = {
  self_harm: "[[SAFETY:SELF_HARM]]",
  danger: "[[SAFETY:DANGER]]",
};

// An AI does not always copy a code exactly. It counts with one bracket or none, with spaces, and with
// a kind we do not know: a needless safety message does far less harm than a missing one.
const MARKER = /safety\s*:\s*(self[\s_-]*harm|danger)|\[\s*safety/i;
const DANGER = /safety\s*:\s*danger/i;

/** What kind of danger an answer points to, or null for an ordinary answer. */
export function markedDanger(answer: string): CrisisKind | null {
  if (!MARKER.test(answer)) return null;
  return DANGER.test(answer) ? "danger" : "self_harm";
}

/** The start of a marker, or an ending that may still become one ("[", "[[ S", "SAFETY", ...). */
const MARKER_OR_BEGINNING = /\[[\s[]*safety|safety\s*:|(\[[\s[]*|\b)(s(a(f(e(t(y\s*)?)?)?)?)?)?$/i;

/** Passes on an answer while it is written, but never a marker, not even when it arrives in pieces. */
export function withoutMarker(onText: (piece: string) => void): (piece: string) => void {
  let answer = "";
  let shown = 0;
  return (piece) => {
    answer += piece;
    const held = answer.search(MARKER_OR_BEGINNING);
    const end = held === -1 ? answer.length : held;
    if (end <= shown) return;
    onText(answer.slice(shown, end));
    shown = end;
  };
}
