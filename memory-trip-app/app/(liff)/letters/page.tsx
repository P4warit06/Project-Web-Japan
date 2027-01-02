import type { Metadata } from "next";
import { idInAddress } from "@/features/common/form";
import { openLetterAction } from "@/features/letters/actions";
import { getPartner } from "@/features/auth/dal";
import { listLetters } from "@/features/letters/service";
import { getT } from "@/lib/i18n/server";
import { LetterBox } from "@/components/letter/letter-box";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PlusIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { Pager } from "@/components/ui/pager";
import { RefreshOnReturn } from "@/components/ui/refresh-on-return";

type Props = { searchParams: Promise<{ cursor?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("letters.title") };
}

export default async function LettersPage({ searchParams }: Props) {
  const cursor = idInAddress((await searchParams).cursor);
  const [{ t, locale }, partner, box] = await Promise.all([getT(), getPartner(), listLetters(cursor)]);
  const isEmpty = !cursor && [box.forMe, box.fromMe, box.opened.items].every((letters) => letters.length === 0);
  return (
    <>
      <RefreshOnReturn />
      <PageHeader
        title={t("letters.title")}
        back={{ href: "/", label: t("nav.home") }}
        actions={
          partner &&
          !isEmpty && (
            <LinkButton href="/letters/new">
              <PlusIcon className="h-5 w-5" />
              {t("letters.new")}
            </LinkButton>
          )
        }
      >
        <p className="mt-3 max-w-[36rem] text-soft">{partner ? t("letters.hint", { name: partner.name }) : t("letters.alone")}</p>
      </PageHeader>
      {partner && isEmpty && (
        <EmptyState
          title={t("letters.empty.title")}
          body={t("letters.empty.body")}
          action={{ href: "/letters/new", label: t("letters.new") }}
        />
      )}
      <LetterBox box={box} t={t} locale={locale} open={openLetterAction} />
      <Pager
        basePath="/letters"
        nextCursor={box.opened.nextCursor}
        hasCursor={Boolean(cursor)}
        moreLabel={t("common.loadMore")}
        firstLabel={t("common.backToNewest")}
      />
    </>
  );
}
