// The name of a person comes from LINE, and they can write into it whatever they like. The other person
// reads it when deciding "is this my partner?", so it must be visible and must not play tricks.
const MAX_LENGTH = 40;
/** For a name in which there is nothing to see. The same in both languages. */
const NO_NAME = "LINE user";

// Line breaks and the like, and signs that turn the direction of the text around.
const TRICKS = /[\p{Cc}\p{Bidi_Control}]/gu;
// Anything one can see: not a space, not an invisible sign (U+200B, U+3164, ...), not a lone accent, and
// not U+2800, a braille letter without dots.
const VISIBLE = /[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cs}\p{M}\u2800]/u;

export function displayNameFrom(lineName: string): string {
  const characters = Array.from(lineName.replace(TRICKS, " ").trim()); // whole ones: an emoji is two units
  const name = characters.slice(0, MAX_LENGTH).join("");
  return VISIBLE.test(name) ? name : NO_NAME;
}
