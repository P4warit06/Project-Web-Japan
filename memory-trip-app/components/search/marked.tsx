import { splitAtWords, type Word } from "@/features/search/text";

/** A text with the searched words marked, as with a pen on paper. */
export function Marked({ text, words }: { text: string; words: Word[] }) {
  return splitAtWords(text, words).map((piece, i) =>
    piece.found ? (
      <mark key={i} className="rounded-[2px] bg-accent/20 text-inherit">
        {piece.text}
      </mark>
    ) : (
      piece.text
    ),
  );
}
