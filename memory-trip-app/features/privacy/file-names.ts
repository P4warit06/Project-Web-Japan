// At most 180 bytes in UTF-8, also in Thai. File systems allow 255 for one name.
const MAX_TITLE_LENGTH = 60;

/** "07 Ramen near the station": a name for a file or folder that every system can unpack. The number
 *  keeps the names in order and unique, whatever is left of the title. */
export function numberedName(n: number, digits: number, title = ""): string {
  const safe = title
    .normalize("NFC")
    .replace(/[\s/\\:*?"<>|]+/g, " ") // these mean something in a path, or Windows forbids them
    .replace(/\p{C}/gu, "") // invisible characters, for example those that turn text around
    .replace(/\.{2,}/g, "."); // ".." means "one folder up"
  const number = String(n).padStart(digits, "0");
  return `${number} ${shorten(safe.trim())}`.replace(/[ .]+$/, ""); // Windows drops these at the end
}

/** Never cuts through a letter: a Thai letter with its vowel and tone mark, or an emoji, is several
 *  characters long. */
function shorten(text: string): string {
  let short = "";
  for (const { segment } of new Intl.Segmenter("th", { granularity: "grapheme" }).segment(text)) {
    if (short.length + segment.length > MAX_TITLE_LENGTH) break;
    short += segment;
  }
  return short;
}
