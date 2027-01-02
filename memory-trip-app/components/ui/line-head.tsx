import Link from "next/link";
import type { TFunction } from "@/lib/i18n";

/** The name of a thing in a list, and the way to change it. Where large text leaves no room next to the name, the link
 *  goes below it. */
export function LineHead({
  name,
  editHref,
  headingLevel,
  t,
  children,
}: {
  name: string;
  editHref: string;
  headingLevel: 2 | 3;
  t: TFunction;
  /** Directly below the name. */
  children?: React.ReactNode;
}) {
  const Heading = `h${headingLevel}` as "h2" | "h3";
  return (
    <div className="flex flex-wrap items-start gap-x-3">
      <div className="min-w-0 flex-[1_1_8rem]">
        <Heading className="voice text-lg leading-[1.4] font-semibold [overflow-wrap:anywhere]">{name}</Heading>
        {children}
      </div>
      <Link
        href={editHref}
        className="-mt-1 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded px-3 text-accent hover:bg-surface-2"
        aria-label={`${t("common.edit")}: ${name}`}
      >
        {t("common.edit")}
      </Link>
    </div>
  );
}
