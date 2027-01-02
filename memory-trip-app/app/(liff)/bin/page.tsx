import type { Metadata } from "next";
import { bringBackAction, deleteForGoodAction, emptyBinAction } from "@/features/bin/actions";
import { listBin } from "@/features/bin/service";
import { idInAddress } from "@/features/common/form";
import { getT } from "@/lib/i18n/server";
import { BinList } from "@/components/bin/bin-list";
import { PageHeader } from "@/components/ui/page-header";
import { Pager } from "@/components/ui/pager";
import { RefreshOnReturn } from "@/components/ui/refresh-on-return";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("bin.title") };
}

export default async function BinPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const cursor = idInAddress((await searchParams).cursor);
  const [{ t }, page] = await Promise.all([getT(), listBin(cursor)]);
  return (
    <>
      <RefreshOnReturn />
      <PageHeader title={t("bin.title")} back={{ href: "/settings", label: t("nav.settings") }}>
        <p className="mt-2 max-w-[36rem] text-soft">{t("bin.hint")}</p>
      </PageHeader>
      <BinList
        key={cursor}
        entries={page.items}
        isFirstPage={!cursor}
        actions={{ bringBack: bringBackAction, deleteForGood: deleteForGoodAction, empty: emptyBinAction }}
      >
        <Pager
          basePath="/bin"
          nextCursor={page.nextCursor}
          hasCursor={Boolean(cursor)}
          moreLabel={t("common.loadMore")}
          firstLabel={t("common.backToNewest")}
        />
      </BinList>
    </>
  );
}
