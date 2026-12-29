"use client";

import type { Carrier } from "@/features/packing/types";
import { useT } from "@/components/i18n/locale-provider";

/** Both, or one of the two. Somebody who is alone in the book has nothing to choose. */
export function PackingWho({ people, carrierId = null }: { people: Carrier[]; carrierId?: string | null }) {
  const t = useT();
  if (people.length < 2) return null;
  const known = people.some((person) => person.id === carrierId) ? carrierId : null;
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{t("packing.who")}</legend>
      <div className="flex flex-wrap gap-2">
        {[{ id: null, name: t("packing.who.both") }, ...people].map(({ id, name }) => (
          <label key={id ?? "both"} className="relative max-w-full">
            <input type="radio" name="carrierId" value={id ?? ""} defaultChecked={known === id} className="chip-input sr-only" />
            <span className="chip [overflow-wrap:anywhere]">{name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
