"use client";

import Form from "next/form";
import { MOODS } from "@/features/memories/types";
import { MAX_QUERY_LENGTH } from "@/features/search/text";
import type { SearchQuery } from "@/features/search/types";
import { useT } from "@/components/i18n/locale-provider";
import { SelectField } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";

/** Works as a plain form too: everything it holds ends up in the address. */
export function SearchForm({ query, tags }: { query: Pick<SearchQuery, "text" | "tag" | "mood">; tags: string[] }) {
  const t = useT();
  return (
    <Form
      action="/search"
      role="search"
      // Without a new page the keyboard of a phone would stay open, on top of the results.
      onSubmit={() => (document.activeElement as HTMLElement | null)?.blur()}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="q" className="font-medium">
          {t("search.box")}
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={query.text}
          maxLength={MAX_QUERY_LENGTH}
          autoComplete="off"
          enterKeyHint="search"
          className="control"
        />
      </div>
      <fieldset>
        <legend className="mb-2 text-soft">{t("search.only")}</legend>
        <div className="grid grid-cols-2 gap-3">
          {tags.length > 0 && (
            <SelectField
              name="tag"
              label={t("search.tag")}
              defaultValue={query.tag ?? ""}
              options={[{ value: "", label: t("search.anyTag") }, ...tags.map((tag) => ({ value: tag, label: `#${tag}` }))]}
            />
          )}
          <SelectField
            name="mood"
            label={t("memories.field.mood")}
            defaultValue={query.mood ?? ""}
            options={[{ value: "", label: t("search.anyMood") }, ...MOODS.map((mood) => ({ value: mood, label: t(`mood.${mood}`) }))]}
          />
        </div>
      </fieldset>
      {/* Below everything that it sends: next to the box, the two lists looked as if they did nothing. */}
      <SubmitButton label={t("search.title")} pendingLabel={t("search.pending")} className="sm:self-start" />
    </Form>
  );
}
