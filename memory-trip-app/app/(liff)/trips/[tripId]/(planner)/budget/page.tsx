import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  addBudgetItemAction,
  addPaybackAction,
  deleteBudgetItemAction,
  deletePaybackAction,
  setRateAction,
  updateBudgetItemAction,
} from "@/features/budget/actions";
import { getBudget } from "@/features/budget/service";
import { getT } from "@/lib/i18n/server";
import { BudgetView } from "@/components/planner/budget-view";

type Props = { params: Promise<{ tripId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("planner.budget") };
}

export default async function BudgetPage({ params }: Props) {
  const { tripId } = await params;
  const [{ t, locale }, budget] = await Promise.all([getT(), getBudget(tripId)]);
  if (!budget) notFound(); // not a trip of this book
  return (
    <BudgetView
      tripId={tripId}
      budget={budget}
      actions={{
        add: addBudgetItemAction,
        update: updateBudgetItemAction,
        remove: deleteBudgetItemAction,
        setRate: setRateAction,
        addPayback: addPaybackAction,
        removePayback: deletePaybackAction,
      }}
      t={t}
      locale={locale}
    />
  );
}
