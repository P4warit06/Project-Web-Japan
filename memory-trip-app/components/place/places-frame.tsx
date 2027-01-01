import type { TFunction } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { PageTabs } from "@/components/ui/page-tabs";

/** The head of the two lists of places: those in the trips, and the wish list. */
export function PlacesFrame({
  t,
  back,
  actions,
  children,
}: {
  t: TFunction;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <PageHeader title={t("nav.places")} back={back} actions={actions}>
        <PageTabs
          label={t("nav.places")}
          tabs={[
            { href: "/places", label: t("places.inTrips") },
            { href: "/places/wishes", label: t("wishes.title") },
          ]}
        />
      </PageHeader>
      {children}
    </>
  );
}
