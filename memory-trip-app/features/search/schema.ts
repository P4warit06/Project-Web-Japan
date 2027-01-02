import { z } from "zod";
import { idField } from "@/features/common/form";
import { MAX_TAG_LENGTH } from "@/features/memories/tags";
import { MOODS } from "@/features/memories/types";
import { readWords } from "./text";
import type { SearchQuery } from "./types";

/** `?q=a&q=b` arrives as a list: the first one counts. */
const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

/** Nothing in an address is an error: what makes no sense is left out. */
const orNull = <T>(schema: z.ZodType<T>) => z.preprocess(first, schema.nullable().catch(null));

const addressSchema = z.object({
  q: z.preprocess(first, z.string().catch("")).transform(readWords),
  // Exactly as it is stored. PostgreSQL refuses the sign NUL.
  tag: orNull(z.string().min(1).max(MAX_TAG_LENGTH).regex(/^[^\0]+$/)),
  mood: orNull(z.enum(MOODS)),
  cursor: orNull(idField),
});

/** Reads the parameters of `/search?q=…&tag=…&mood=…&cursor=…`. */
export function readSearch(params: Record<string, string | string[] | undefined>): SearchQuery {
  const { q, ...rest } = addressSchema.parse(params);
  return { ...q, ...rest };
}

export const asksForSomething = ({ words, tag, mood }: SearchQuery): boolean => words.length > 0 || Boolean(tag || mood);
