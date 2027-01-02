// Pure helpers (safe in Server and Client Components).
// Dates are "floating" local times stored as UTC, so everything is formatted in UTC:
// a memory typed as 21:00 must read 21:00 whatever the viewer's time zone is.
// Years are Gregorian (th-TH-u-ca-gregory) so photos, phones and LINE all agree.
import type { Locale } from "@/lib/i18n/config";
import type { MessageKey, TFunction } from "@/lib/i18n";
import type { Person } from "@/features/auth/types";
import type { BinEntryDTO } from "@/features/bin/types";
import type { Stop, When } from "@/features/bookings/days";
import type { BookingKind } from "@/features/bookings/types";
import { bookingHref } from "@/features/bookings/urls";
import type { Currency } from "@/features/budget/types";
import type { LetterHead } from "@/features/letters/types";
import type { Hearts } from "@/features/media/types";
import type { WishDTO } from "@/features/wishes/types";
import type { Days } from "@/features/years/types";

function tag(locale: Locale): string {
  return locale === "th" ? "th-TH-u-ca-gregory" : "en-GB";
}

function parse(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmt(iso: string, locale: Locale, options: Intl.DateTimeFormatOptions): string {
  const d = parse(iso);
  if (!d) return "";
  return new Intl.DateTimeFormat(tag(locale), { timeZone: "UTC", ...options }).format(d);
}

export function formatDate(iso: string, locale: Locale): string {
  return fmt(iso, locale, { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string, locale: Locale): string {
  return fmt(iso, locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

/** A real moment, not a memory's floating time: shown in the reader's own time zone. The browser knows it,
 *  the server has to say it (getTimeZone). */
export function formatMoment(date: Date, locale: Locale, timeZone?: string): string {
  return new Intl.DateTimeFormat(tag(locale), {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** The date a film camera burns into a print: 29 March 2026 -> "'26 3 29". Gregorian, UTC. */
export function filmDate(iso: string): string {
  const d = parse(iso);
  if (!d) return "";
  return `'${String(d.getUTCFullYear()).slice(-2)} ${d.getUTCMonth() + 1} ${d.getUTCDate()}`;
}

export function formatMonth(iso: string, locale: Locale): string {
  return fmt(iso, locale, { month: "long", year: "numeric" });
}

/** "Feb", "ก.พ." */
export function formatShortMonth(iso: string, locale: Locale): string {
  return fmt(iso, locale, { month: "short" });
}

/** "February", on a page that says which year it is. */
export function formatMonthName(iso: string, locale: Locale): string {
  return fmt(iso, locale, { month: "long" });
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** Start and end labels of a trip; either may be null. */
export function formatTripEnds(
  start: string | null,
  end: string | null,
  locale: Locale,
): { from: string | null; to: string | null } {
  return {
    from: start ? formatDate(start, locale) : null,
    to: end && end !== start ? formatDate(end, locale) : null,
  };
}

/** `<input type="date">` value from an ISO string. */
export function toDateInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

/** `<input type="datetime-local">` value from an ISO string. */
export function toDateTimeInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 16) : "";
}

const LINE_COUNT = 6;

/** Stable colour per trip, so a trip is the same line everywhere. */
export function tripColorIndex(tripId: string): number {
  let h = 0;
  for (let i = 0; i < tripId.length; i++) h = (h * 31 + tripId.charCodeAt(i)) >>> 0;
  return h % LINE_COUNT;
}

export function lineStyle(tripId: string): React.CSSProperties {
  return { "--line": `var(--line-${tripColorIndex(tripId)})` } as React.CSSProperties;
}

/** A day of the plan: "Sat 3 Apr", or "Sat, 3 Apr 2027" where the year is not clear from the page. */
export function formatDay(day: string, locale: Locale, withYear = false): string {
  return fmt(day, locale, { weekday: "short", day: "numeric", month: "short", ...(withYear && { year: "numeric" }) });
}

/** "28 Mar – 3 Apr", "1–10 Apr", or a single day. */
export function formatDays({ first, last }: Days, locale: Locale, withYear = false): string {
  const format = new Intl.DateTimeFormat(tag(locale), { timeZone: "UTC", day: "numeric", month: "short", ...(withYear && { year: "numeric" }) });
  return format.formatRange(new Date(first), new Date(last));
}

/** A day in full: "Sunday 14 February 2027". */
export function formatLongDay(day: string, locale: Locale): string {
  return fmt(day, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** 570 -> "09:30": minutes after midnight, as in the plan of a trip. */
export function formatClock(minutes: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

/** An amount in the smallest unit (yen, or satang): "¥1,200", "฿350" or "฿350.50". */
export function formatMoney(amount: number, currency: Currency, locale: Locale): string {
  const isBaht = currency === "THB";
  return new Intl.NumberFormat(tag(locale), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: isBaht && amount % 100 !== 0 ? 2 : 0,
  }).format(isBaht ? amount / 100 : amount);
}

/** "Alex paid for Sam", "Alex pays", "For Sam". Null: both for both, which goes without saying. */
export function whoPaid(
  t: TFunction,
  { by, paidFor, spent }: { by?: Person | null; paidFor?: Person | null; spent: number | null },
): string | null {
  if (!by) return paidFor ? t("budget.who.for", { name: paidFor.name }) : null;
  if (by.id === paidFor?.id) return t("budget.who.own", { name: by.name });
  const isPaid = spent !== null;
  return paidFor
    ? t(isPaid ? "budget.who.paidFor" : "budget.who.paysFor", { name: by.name, other: paidFor.name })
    : t(isPaid ? "budget.who.paid" : "budget.who.pays", { name: by.name });
}

/** "Added by Sam. You both want to go." What one's own heart beside it says already is left out. */
export function whoWants(
  t: TFunction,
  { addedBy, hearts }: Pick<WishDTO, "addedBy" | "hearts">,
  me: { id: string; wants: boolean },
): string {
  const by = addedBy?.id === me.id ? null : addedBy;
  const other = hearts.find(({ id }) => id !== me.id);
  if (by && by.id === other?.id && !me.wants) return t("wishes.byWants", { name: by.name });
  return [
    by && t("wishes.by", { name: by.name }),
    other && (me.wants ? t("wishes.both") : t("wishes.wants", { name: other.name })),
  ].filter(Boolean).join(" ");
}

/** "A letter to Sam", "A letter from Alex". */
export function letterTitle(t: TFunction, { isMine, other }: Pick<LetterHead, "isMine" | "other">): string {
  if (other === null) return t(isMine ? "letters.toNobody" : "letters.toMe");
  return t(isMine ? "letters.to" : "letters.from", { name: other });
}

/** "Opens on Sunday 14 February 2027", or only "For …" once the day has come, or if nobody will ever open it. */
export function letterDay(t: TFunction, { day, isReady, isOpened, other }: LetterHead, locale: Locale): string {
  const isStillClosed = !isReady && !isOpened && other !== null;
  return t(isStillClosed ? "letters.opensOn" : "letters.forDay", { day: formatLongDay(day, locale) });
}

/** "Flight", "Hotel"; of a kind that we have no word for: "Booking". */
export const bookingKind = (t: TFunction, kind: BookingKind): string => t(kind === "other" ? "bookings.one" : `bookings.kind.${kind}`);

/** What its start and its end are called: "Departure" and "Arrival", "Check-in" and "Check-out". */
export function endNames(t: TFunction, kind: BookingKind): { start: string; end: string } {
  const sort = kind === "flight" || kind === "train" ? "travel" : kind === "hotel" ? "hotel" : "other";
  return { start: t(`bookings.start.${sort}`), end: t(`bookings.end.${sort}`) };
}

/** Where a booking begins, and where it ends if anybody has said so. */
export function bookingEnds(t: TFunction, { kind, day, startsAt, endDay, endsAt }: When): { label: string; day: string; time: string | null }[] {
  const { start, end } = endNames(t, kind);
  const time = (minutes: number | null) => (minutes === null ? null : formatClock(minutes));
  const hasEnd = endDay !== null || endsAt !== null;
  return [{ label: start, day, time: time(startsAt) }, ...(hasEnd ? [{ label: end, day: endDay ?? day, time: time(endsAt) }] : [])];
}

/** What stands below a booking in the plan: "Check-in", or if it is there only once "Train or bus, until 11:21". */
export function stopLabel(t: TFunction, { booking, isEnd }: Pick<Stop, "booking" | "isEnd">): string {
  const { kind, day, endDay, endsAt } = booking;
  const { start, end } = endNames(t, kind);
  if (endDay !== null && endDay !== day) return isEnd ? end : start;
  const what = bookingKind(t, kind);
  return endsAt === null ? what : t("bookings.until", { what, time: formatClock(endsAt) });
}

type CountKind = "trips" | "places" | "wishes" | "memories" | "photos" | "yearsAgo" | "daysLeft" | "daysAway";

/** "1 trip" / "3 trips" using Intl.PluralRules so both languages stay correct. */
export function countLabel(t: TFunction, locale: Locale, kind: CountKind, n: number): string {
  const form = new Intl.PluralRules(locale).select(n) === "one" ? "one" : "other";
  return t(`count.${kind}.${form}` as MessageKey, { count: n });
}

/** What lies in the bin: "Kyoto in spring", "3 photos". */
export function binTitle(t: TFunction, { kind, tripTitle, memory, booking, photos }: BinEntryDTO, locale: Locale): string {
  return kind === "photos" ? countLabel(t, locale, "photos", photos) : ((memory ?? booking)?.title ?? tripTitle);
}

/** The same in the middle of a sentence: "“Kyoto in spring”", "3 photos". */
export function binName(t: TFunction, entry: BinEntryDTO, locale: Locale): string {
  const title = binTitle(t, entry, locale);
  return entry.kind === "photos" ? title : `“${title}”`;
}

/** Where it is again once it has come back. */
export function binHref({ kind, tripId, memory, booking, photos, some }: BinEntryDTO): string {
  if (memory) return `/memories/${memory.id}`;
  if (booking) return bookingHref(tripId, booking.id);
  if (kind === "trip") return `/trips/${tripId}`;
  return photos === 1 && some[0] ? `/gallery/${some[0].id}` : galleryHref({ tripId });
}

/** The gallery: everything, or only the photos of one trip, or only those with hearts. */
export function galleryHref({ tripId, hearts }: { tripId?: string; hearts?: Hearts }): string {
  const query = new URLSearchParams({ ...(tripId && { trip: tripId }), ...(hearts && { hearts }) }).toString();
  return query ? `/gallery?${query}` : "/gallery";
}

export function mapsHref(place: {
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}): string {
  const q =
    place.latitude != null && place.longitude != null
      ? `${place.latitude},${place.longitude}`
      : [place.name, place.address].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
