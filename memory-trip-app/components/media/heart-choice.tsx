import type { Hearts } from "@/features/media/types";
import type { TFunction } from "@/lib/i18n";
import { ChipLinks } from "@/components/ui/chip-links";
import { EmptyState } from "@/components/ui/empty-state";

/** What stands behind `?hearts=` in the address, if this page offers it. */
export const readHearts = (choices: readonly Hearts[], value: unknown): Hearts | undefined => choices.find((hearts) => hearts === value);

/** All photos, or only those with hearts. `alone`: as long as nobody else is in the book, there is no photo that both love. */
export function HeartChoice({
  label,
  choices,
  current,
  alone,
  hrefOf,
  t,
}: {
  /** What the choice is about, where the page does not say it. */
  label?: string;
  choices: readonly Hearts[];
  current?: Hearts;
  alone: boolean;
  hrefOf: (hearts?: Hearts) => string;
  t: TFunction;
}) {
  const offered = [undefined, ...choices.filter((hearts) => !(alone && hearts === "both"))];
  return (
    <ChipLinks
      label={label ?? t("tidy.show")}
      showLabel={label !== undefined}
      links={offered.map((hearts) => ({ href: hrefOf(hearts), name: t(`hearts.show.${hearts ?? "all"}`), isCurrent: hearts === current }))}
    />
  );
}

/** No photo has the hearts that were asked for: how to give them, and the way back to all photos. */
export function NoHearts({ hearts, allHref, t }: { hearts: Hearts; allHref: string; t: TFunction }) {
  return <EmptyState title={t(`hearts.none.${hearts}`)} body={t("hearts.how")} action={{ href: allHref, label: t("gallery.showAll") }} />;
}
