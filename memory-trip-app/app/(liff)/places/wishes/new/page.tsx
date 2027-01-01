import type { Metadata } from "next";
import { createWishAction } from "@/features/wishes/actions";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceForm } from "@/components/place/place-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("wishes.new") };
}

export default async function NewWishPage() {
  const { t } = await getT();
  return (
    <>
      <PageHeader title={t("wishes.new")} back={{ href: "/places/wishes", label: t("wishes.title") }} />
      <PlaceForm action={createWishAction} cancelHref="/places/wishes" saveLabel={t("wishes.save")} />
    </>
  );
}
