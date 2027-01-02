import { useEffect } from "react";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { TabBar } from "@/components/shell/tab-bar";
import { Routes, type Route } from "./router";
import { demoText } from "./strings";
import { NotFound, useView } from "./view";
import { BinPage } from "./pages/bin";
import { BookingsPage, EditBookingPage, NewBookingPage } from "./pages/bookings";
import { BudgetPage } from "./pages/budget";
import { BookPage } from "./pages/book";
import { ChatPage } from "./pages/chat";
import { GalleryPage, PhotoPage } from "./pages/gallery";
import { HomePage } from "./pages/home";
import { EditMemoryPage, MemoriesPage, MemoryPage, NewMemoryPage } from "./pages/memories";
import { PackingPage } from "./pages/packing";
import { PlanPage } from "./pages/plan";
import { SearchPage } from "./pages/search";
import { SettingsPage } from "./pages/settings";
import { TidyPage } from "./pages/tidy";
import { EditPlacePage, EditTripPage, NewPlacePage, NewTripPage, PlacesPage, TripPage, TripsPage } from "./pages/trips";
import { EditWishPage, NewWishPage, WishesPage } from "./pages/wishes";
import { YearBookRoute, YearPage } from "./pages/years";

// Order matters only where two patterns have the same length: fixed words ("new") first.
const routes: Route[] = [
  { path: "/", render: () => <HomePage /> },
  { path: "/trips", render: () => <TripsPage /> },
  { path: "/trips/new", render: () => <NewTripPage /> },
  { path: "/trips/:tripId", render: (p) => <TripPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/edit", render: (p) => <EditTripPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/photos", render: (p) => <TidyPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/plan", render: (p) => <PlanPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/bookings", render: (p) => <BookingsPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/bookings/new", render: (p) => <NewBookingPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/bookings/:bookingId/edit", render: (p) => <EditBookingPage tripId={p.tripId} bookingId={p.bookingId} /> },
  { path: "/trips/:tripId/packing", render: (p) => <PackingPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/budget", render: (p) => <BudgetPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/book", render: (p) => <BookPage tripId={p.tripId} /> },
  { path: "/trips/:tripId/places/new", render: (p) => <NewPlacePage tripId={p.tripId} /> },
  { path: "/trips/:tripId/places/:placeId/edit", render: (p) => <EditPlacePage tripId={p.tripId} placeId={p.placeId} /> },
  { path: "/years/:year", render: (p) => <YearPage year={p.year} /> },
  { path: "/years/:year/book", render: (p) => <YearBookRoute year={p.year} /> },
  { path: "/places", render: () => <PlacesPage /> },
  { path: "/places/wishes", render: () => <WishesPage /> },
  { path: "/places/wishes/new", render: () => <NewWishPage /> },
  { path: "/places/wishes/:wishId/edit", render: (p) => <EditWishPage wishId={p.wishId} /> },
  { path: "/memories", render: () => <MemoriesPage /> },
  { path: "/memories/new", render: () => <NewMemoryPage /> },
  { path: "/memories/:memoryId", render: (p) => <MemoryPage memoryId={p.memoryId} /> },
  { path: "/memories/:memoryId/edit", render: (p) => <EditMemoryPage memoryId={p.memoryId} /> },
  { path: "/gallery", render: () => <GalleryPage /> },
  { path: "/gallery/:mediaId", render: (p) => <PhotoPage mediaId={p.mediaId} /> },
  { path: "/search", render: () => <SearchPage /> },
  { path: "/chat", render: () => <ChatPage /> },
  { path: "/settings", render: () => <SettingsPage /> },
  { path: "/bin", render: () => <BinPage /> },
];

function Shell() {
  const { t, locale } = useView();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <div>
      <a
        href="#main"
        onClick={(e) => {
          // A plain "#main" link would change the route, so move focus by hand instead.
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-4 focus:py-3 focus:font-semibold"
      >
        {t("a11y.skip")}
      </a>
      <TabBar
        brand={t("app.name")}
        cta={{ href: "/memories/new", label: t("memories.new") }}
        navLabel={t("nav.label")}
        labels={{
          home: t("nav.home"),
          trips: t("nav.trips"),
          memories: t("nav.memories"),
          gallery: t("nav.gallery"),
          places: t("nav.places"),
          chat: t("nav.chat"),
          settings: t("nav.settings"),
        }}
      />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[42rem] pt-[calc(1.5rem+env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:px-10 md:pb-20 lg:pt-[calc(var(--nav-h)+3px+3rem)] print:max-w-none print:p-0"
      >
        <Routes routes={routes} fallback={<NotFound />} />
        <p role="note" className="note mt-12 print:hidden">
          {demoText[locale].banner}
        </p>
      </main>
    </div>
  );
}

export function App() {
  const { locale } = useView();
  return (
    <LocaleProvider locale={locale}>
      <Shell />
    </LocaleProvider>
  );
}
