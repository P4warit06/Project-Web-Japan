import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deleteWishAction, updateWishAction } from "@/features/wishes/actions";
import { getWish } from "@/features/wishes/service";
import { getT } from "@/lib/i18n/server";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceForm } from "@/components/place/place-form";

type Props = { params: Promise<{ wishId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("wishes.edit") };
}

export default async function EditWishPage({ params }: Props) {
  const { wishId } = await params;
  const [{ t }, wish] = await Promise.all([getT(), getWish(wishId)]);
  if (!wish) notFound();
  return (
    <>
      <PageHeader title={t("wishes.edit")} back={{ href: "/places/wishes", label: t("wishes.title") }} />
      <PlaceForm action={updateWishAction} place={wish} cancelHref="/places/wishes" saveLabel={t("wishes.save")} />
      <div className="mt-10 border-t border-rule pt-6">
        <ConfirmDelete
          action={deleteWishAction}
          id={wish.id}
          triggerLabel={t("wishes.delete")}
          title={t("wishes.delete.title")}
          body={t("wishes.delete.body", { name: wish.name })}
          confirmLabel={t("wishes.delete.confirm")}
          pendingLabel={t("common.deleting")}
          cancelLabel={t("common.cancel")}
        />
      </div>
    </>
  );
}
