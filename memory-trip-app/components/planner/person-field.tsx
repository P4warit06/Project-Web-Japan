"use client";

import type { Person } from "@/features/auth/types";
import { useT } from "@/components/i18n/locale-provider";
import { ChipField } from "@/components/ui/fields";

/** Both, or one of the two. Somebody who is alone in the book has nothing to choose. */
export function PersonField({
  name,
  label,
  hint,
  people,
  personId = null,
}: {
  name: string;
  label: string;
  hint?: string;
  people: Person[];
  personId?: string | null;
}) {
  const t = useT();
  if (people.length < 2) return null;
  return (
    <ChipField
      name={name}
      label={label}
      hint={hint}
      options={[{ value: "", label: t("planner.both") }, ...people.map((person) => ({ value: person.id, label: person.name }))]}
      defaultValue={people.find((person) => person.id === personId)?.id ?? ""}
    />
  );
}
