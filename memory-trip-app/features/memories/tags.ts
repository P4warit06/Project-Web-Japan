// How a tag is written. The demo in the browser shares this, so nothing in here may need the database.
import { cleanText } from "@/lib/clean-text";

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

/** Splits "Kyoto, #food ,kyoto" into ["kyoto","food"]. Returns null if too many / too long. */
export function normalizeTags(raw: string): string[] | null {
  const seen = new Set<string>();
  for (const part of cleanText(raw).split(",")) {
    const name = part.replace(/^[\s#]+/, "").trim().replace(/\s+/g, " ").toLowerCase();
    if (!name) continue;
    if (name.length > MAX_TAG_LENGTH) return null;
    seen.add(name);
  }
  return seen.size > MAX_TAGS ? null : [...seen];
}
