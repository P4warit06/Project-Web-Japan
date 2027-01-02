import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/features/auth/dal";
import { getDashboard } from "@/features/dashboard/service";
import { getBookPeople } from "@/features/invite/service";
import { openLetterAction } from "@/features/letters/actions";
import { getNextLetter } from "@/features/letters/service";
import { getBookState } from "@/features/privacy/service";
import { getT } from "@/lib/i18n/server";
import { PartnerNotice } from "@/components/auth/partner-notice";
import { countLabel } from "@/components/format";
import { LinkButton } from "@/components/ui/button";
import { LetterForYou, LetterWaits } from "@/components/home/letter-for-you";
import { LookBackLink } from "@/components/home/look-back";
import { MemoryDaySection } from "@/components/home/memory-day";
import { TripCountdown } from "@/components/home/trip-countdown";
import { EmptyState } from "@/components/ui/empty-state";
import { PlusIcon } from "@/components/ui/icons";
import { RefreshOnReturn } from "@/components/ui/refresh-on-return";
import { MemoryStops } from "@/components/memory/memory-stops";
import { DeletionNotice } from "@/components/privacy/deletion-notice";
import { SearchLink } from "@/components/search/search-link";
import { Hero } from "@/components/shell/hero";
import { Statement } from "@/components/shell/statement";
import { TripRouteList } from "@/components/trip/trip-route";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.home") };
}

export default async function DashboardPage() {
  // Everything at once: a notice that asked for itself would start only when the rest is there.
  const [{ t, locale }, user, data, people, book, letter] = await Promise.all([
    getT(),
    getCurrentUser(),
    getDashboard(),
    getBookPeople(),
    getBookState(),
    getNextLetter(),
  ]);
  const addMemoryHref = data.memoryTripId ? `/memories/new?trip=${encodeURIComponent(data.memoryTripId)}` : "/trips/new";
  const isEmpty = data.counts.trips === 0;

  return (
    <>
      <RefreshOnReturn />
      {/* Here stands only what nobody should miss. The margin makes room for the dark band below, which moves up by the
          padding of the page. */}
      <div className="mb-[calc(3rem+env(safe-area-inset-top))] flex flex-col gap-6 empty:hidden lg:mb-[4.5rem]">
        <PartnerNotice people={people} t={t} />
        <DeletionNotice book={book} t={t} />
        {letter?.isReady && <LetterForYou letter={letter} t={t} locale={locale} open={openLetterAction} />}
      </div>
      <div>
        <Hero
          title={t("dashboard.hero.title")}
          sub={t("dashboard.hero.sub")}
          cta={
            <LinkButton href={addMemoryHref} variant="light">
              <PlusIcon className="h-5 w-5" />
              {t("memories.new")}
            </LinkButton>
          }
        />
        <Statement lead={t("dashboard.statement.lead")} emphasis={t("dashboard.statement.emphasis")} />
      </div>
    <div className="mt-12 flex flex-col gap-10">
      <header>
        <h2 className="display text-[clamp(2rem,5vw,3rem)] [overflow-wrap:anywhere]">
          {t("dashboard.greeting", { name: user?.displayName ?? "" })}
        </h2>
        <p className="mt-2 text-soft">
          {isEmpty
            ? t("dashboard.emptyLead")
            : t("dashboard.summary", {
                trips: countLabel(t, locale, "trips", data.counts.trips),
                places: countLabel(t, locale, "places", data.counts.places),
                memories: countLabel(t, locale, "memories", data.counts.memories),
              })}
        </p>
        {/* Two by two on a phone. With very large letters one below the other, so that no word breaks. */}
        <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,100%),1fr))] gap-3 sm:flex">
          {!isEmpty && (
            <LinkButton href="/trips/new" variant="secondary">
              {t("trips.new")}
            </LinkButton>
          )}
          <LinkButton href="/chat" variant="secondary">
            {t("chat.open")}
          </LinkButton>
          <LinkButton href="/letters" variant="secondary">
            {t("letters.title")}
          </LinkButton>
          {!isEmpty && <SearchLink t={t} />}
        </div>
      </header>

      {letter && !letter.isReady && <LetterWaits letter={letter} t={t} locale={locale} />}
      {isEmpty ? (
        <EmptyState
          title={t("trips.empty.title")}
          body={t("trips.empty.body")}
          action={{ href: "/trips/new", label: t("trips.new") }}
        />
      ) : (
        <>
          {data.tripDays && <TripCountdown trip={data.tripDays} t={t} />}
          {data.memoryDay && <MemoryDaySection day={data.memoryDay} t={t} locale={locale} />}
          {data.lookBack && <LookBackLink lookBack={data.lookBack} t={t} locale={locale} />}
          <section aria-labelledby="latest-trips">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3">
              <h2 id="latest-trips" className="text-lg font-semibold">
                {t("dashboard.latestTrips")}
              </h2>
              <Link href="/trips" className="-mr-2 inline-flex min-h-11 items-center px-2 text-accent underline underline-offset-2">
                {t("dashboard.seeAllTrips")}
              </Link>
            </div>
            <TripRouteList trips={data.latestTrips} t={t} locale={locale} />
          </section>
          <section aria-labelledby="recent-memories">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3">
              <h2 id="recent-memories" className="text-lg font-semibold">
                {t("dashboard.recentMemories")}
              </h2>
              <Link href="/memories" className="-mr-2 inline-flex min-h-11 items-center px-2 text-accent underline underline-offset-2">
                {t("dashboard.seeAllMemories")}
              </Link>
            </div>
            {data.recentMemories.length > 0 ? (
              <MemoryStops
                memories={data.recentMemories}
                t={t}
                locale={locale}
                showTrip
                tone="neutral"
              />
            ) : (
              <EmptyState
                title={t("memories.empty.title")}
                body={t("memories.empty.body")}
                action={{ href: addMemoryHref, label: t("memories.new") }}
              />
            )}
          </section>
        </>
      )}
    </div>
    </>
  );
}
