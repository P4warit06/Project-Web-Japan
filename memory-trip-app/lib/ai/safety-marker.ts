// The second safety net. The word list (lib/security/crisis.ts) runs first and stays the main rule. A
// real AI is told (prompts.ts) to answer with nothing but one of these markers when it notices danger
// that the list missed; the person then gets the fixed safety message and never sees the marker.
import type { CrisisKind } from "@/lib/security/crisis";

export const SAFETY_MARKERS: Record<CrisisKind, string> = {
  self_harm: "[[SAFETY:SELF_HARM]]",
  danger: "[[SAFETY:DANGER]]",
};

/** What kind of danger an answer points to, or null for an ordinary answer. */
export function markedDanger(answer: string): CrisisKind | null {
  if (!/\[\[safety/i.test(answer)) return null;
  return /\[\[safety:danger/i.test(answer) ? "danger" : "self_harm";
}

/** The start of a marker, or an ending that may still become one ("[", "[[", "[[S", ...). */
const MARKER_OR_BEGINNING = /\[\[safety|\[(\[(s(a(f(et?)?)?)?)?)?$/i;

/** Passes on an answer while it is written, but never a marker, not even when it arrives in pieces. */
export function withoutMarker(onText: (piece: string) => void): (piece: string) => void {
  let answer = "";
  let shown = 0;
  return (piece) => {
    answer += piece;
    const held = answer.search(MARKER_OR_BEGINNING);
    const end = held === -1 ? answer.length : held;
    if (end > shown) onText(answer.slice(shown, end));
    shown = end;
  };
}
