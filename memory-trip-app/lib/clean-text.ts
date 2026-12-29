/** Signs without a shape, common in text copied from websites: soft hyphen, zero width space, word joiner, BOM. */
const INVISIBLE = /[\u00ad\u200b\u2060\ufeff]/g;

/** One way to write what looks the same: é as one sign and not as two, a line break as one sign (forms send two), and
 *  nothing that nobody can see. Texts are stored like this, or a search would not find them and nobody knew why.
 *  https://www.w3.org/TR/charmod-norm/ */
export const cleanText = (text: string): string => 
  text.normalize("NFC").replace(INVISIBLE, "").replace(/\r\n?/g, "\n");
