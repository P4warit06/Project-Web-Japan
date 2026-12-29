/** "Socks, toothbrush" -> two things. Commas of Thai, Japanese and Chinese keyboards count too.
 *  (Its own file: the page uses it as well, and schema.ts would bring all of zod to the phone.) */
export function splitNames(text: string): string[] {
  return text.split(/[,，、\r\n]/).map((name) => name.trim()).filter(Boolean);
}
