import type { TFunction } from "@/lib/i18n";
import { TagLink } from "./tag-link";

/** All tags, like the index at the back of a travel book. */
export function TagIndex({ tags, t }: { tags: string[]; t: TFunction }) {
  if (tags.length === 0) return null;
  return (
    <section aria-labelledby="all-tags">
      <h2 id="all-tags" className="mb-2 text-lg font-semibold">
        {t("search.tags")}
      </h2>
      <ul className="flex flex-wrap gap-x-5">
        {tags.map((tag) => (
          <li key={tag}>
            <TagLink tag={tag} />
          </li>
        ))}
      </ul>
    </section>
  );
}
