import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  addPackingItemsAction,
  addStarterListAction,
  deletePackingItemAction,
  setPackedAction,
  updatePackingItemAction,
} from "@/features/packing/actions";
import { getPackingList } from "@/features/packing/service";
import { getT } from "@/lib/i18n/server";
import { PackingList } from "@/components/planner/packing-list";

type Props = { params: Promise<{ tripId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("planner.packing") };
}

export default async function PackingPage({ params }: Props) {
  const { tripId } = await params;
  const list = await getPackingList(tripId); // null: not a trip of this book
  if (!list) notFound();
  return (
    <PackingList
      tripId={tripId}
      list={list}
      actions={{
        add: addPackingItemsAction,
        addStarter: addStarterListAction,
        setPacked: setPackedAction,
        update: updatePackingItemAction,
        remove: deletePackingItemAction,
      }}
    />
  );
}
