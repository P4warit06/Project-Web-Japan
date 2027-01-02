// The text files in the ZIP. Every field is named here one by one, so ids and storage keys
// stay out.
import {
  bookingEnds,
  bookingKind,
  formatClock,
  formatDate,
  formatDateTime,
  formatLongDay,
  formatMoney,
  formatTripEnds,
  letterDay,
  letterTitle,
  whoPaid,
} from "@/components/format";
import { BUDGET_CATEGORIES, type Currency } from "@/features/budget/types";
import { PHOTO_SIDE } from "@/features/media/size";
import { MOODS } from "@/features/memories/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import type { ExportedBook } from "./export-data";
import type { Part } from "./export-parts";

type Language = { t: TFunction; locale: Locale };
type ExportedTrip = ExportedBook["trips"][number];

const UTF8_MARK = "\uFEFF"; // without it, some phones and Windows programs show Thai as garbage
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
const joined = (parts: (string | null | false | undefined)[], separator = "\n\n") => parts.filter(Boolean).join(separator);

/** Yen, or baht with two decimals. The database counts in yen and satang. */
const inUnits = (amount: number | null, currency: string) => (amount !== null && currency === "THB" ? amount / 100 : amount);

/** Midnight means that only the day is known. */
const withoutMidnight = (time: string) => time.replace("T00:00:00", "");

/** For programs. The times of memories and photos are local times as typed, so they carry no time zone. */
export function dataJson(book: ExportedBook, exportedAt: Date): string {
  const speaker: Record<string, string> = { user: "you", assistant: "bot", system: "safety message" };
  const data = {
    exportedAt: exportedAt.toISOString(),
    book: book.name,
    people: book.people,
    trips: book.trips.map(({ title, description, startDate, endDate, places, plan, bookings, packing, budget, paybacks, satangPer100Yen, memories, photos }) => ({
      title,
      description,
      startDate: day(startDate),
      endDate: day(endDate),
      places,
      plan: plan.map((item) => ({
        day: day(item.day),
        time: item.startsAt === null ? null : formatClock(item.startsAt),
        title: item.title,
        note: item.note,
        place: item.place?.name ?? null,
      })),
      bookings: bookings.map(({ kind, title, day, startsAt, endDay, endsAt, number, address, note, ticketFiles }) => ({
        kind, title, day, time: startsAt === null ? null : formatClock(startsAt), endDay, endTime: endsAt === null ? null : formatClock(endsAt),
        number, address, note, tickets: ticketFiles,
      })),
      packing: packing.map((item) => ({ name: item.name, carriedBy: item.carrier?.displayName ?? null, packed: item.packed })),
      budget: {
        bahtPer100Yen: inUnits(satangPer100Yen, "THB"),
        items: budget.map(({ name, category, currency, planned, spent, by, paidFor }) => ({
          name, category, currency, planned: inUnits(planned, currency), spent: inUnits(spent, currency),
          paidBy: by?.name ?? null, paidFor: paidFor?.name ?? null,
        })),
        paybacks: paybacks.map(({ from, to, currency, amount }) => ({ from, to, currency, amount: inUnits(amount, currency) })),
      },
      memories: memories.map((memory) => ({
        title: memory.title,
        content: memory.content,
        happenedAt: memory.happenedAt.toISOString().slice(0, 16),
        mood: memory.mood,
        tags: memory.tags.map((tag) => tag.name),
        writtenBy: memory.author?.name ?? null,
        sides: memory.sides.map(({ name, heart, content }) => ({ from: name, heart, text: content })),
        photos: memory.photoFiles,
      })),
      photos: photos.map(({ file, takenAt, createdAt, width, height, lovedBy }) => ({
        file,
        takenAt: takenAt && withoutMidnight(takenAt.toISOString().slice(0, 19)),
        addedAt: createdAt.toISOString(),
        width,
        height,
        lovedBy,
      })),
    })),
    wishes: book.wishes.map(({ name, address, note, latitude, longitude, addedBy, hearts }) => ({
      name, address, note, latitude, longitude, addedBy: addedBy?.name ?? null, wantedBy: hearts.map((person) => person.name),
    })),
    onlyYours: {
      chat: book.chat.map(({ role, content, createdAt }) => ({ from: speaker[role] ?? role, text: content, at: createdAt.toISOString() })),
      chatbot: book.chatbot,
      letters: book.letters.map(({ isMine, other, writtenOn, day: opensOn, isOpened, content }) => ({
        from: isMine ? book.me : other,
        to: isMine ? other : book.me,
        writtenOn, opensOn, opened: isOpened, text: content,
      })),
    },
  };
  return JSON.stringify(data, null, 2);
}

/** For people: trips with their plan, places and memories, in the order they happened, and then the wish list. */
export function memoriesText(book: ExportedBook, language: Language): string {
  const trips = book.trips.map((trip) => tripText(trip, language));
  return `${UTF8_MARK}${joined([`${book.name}\n${book.people.join(", ")}`, ...trips, wishesText(book, language)])}\n`;
}

/** In a file of their own: memories.txt can be given away with the photos, booking numbers better not. */
export function bookingsText({ trips }: ExportedBook, { t, locale }: Language): string {
  const texts = trips.filter((trip) => trip.bookings.length > 0).map((trip) => {
    const bookings = trip.bookings.map((booking) => joined([
      `${bookingKind(t, booking.kind)}: ${booking.title}`,
      ...bookingEnds(t, booking).map(({ label, day, time }) => `${label}: ${joined([formatDate(day, locale), time], " ")}`),
      booking.number && `${t("bookings.field.number")}: ${booking.number}`,
      booking.address,
      booking.note,
      booking.ticketFiles.length > 0 && `${t("bookings.tickets")}: ${booking.ticketFiles.join(", ")}`,
    ], "\n"));
    return joined([titled(trip.title), ...bookings]);
  });
  return `${UTF8_MARK}${joined(texts)}\n`;
}

/** The letters this person wrote or has opened. In a file of their own, because memories.txt is for both. */
export function lettersText({ letters }: ExportedBook, { t, locale }: Language): string {
  const texts = letters.map((letter) => {
    const dates = [t("letters.writtenOn", { day: formatLongDay(letter.writtenOn, locale) }), letterDay(t, letter, locale)];
    return joined([titled(letterTitle(t, letter), dates.join("\n")), letter.content]);
  });
  return `${UTF8_MARK}${joined(texts)}\n`;
}

const titled = (title: string, details?: string) => joined(["=".repeat(40), title, details], "\n");
const heartsOf = (names: string[]) => names.length > 0 && `❤ ${names.join(", ")}`;
const placeLine = (place: { name: string; address: string | null; note: string | null }) => joined([place.name, place.address, place.note], ", ");

function wishesText({ wishes }: ExportedBook, { t }: Language): string | null {
  if (wishes.length === 0) return null;
  const lines = wishes.map(({ hearts, ...wish }) => `- ${joined([placeLine(wish), heartsOf(hearts.map((person) => person.name))], " ")}`);
  return joined([titled(t("wishes.title")), lines.join("\n")]);
}

function tripText(trip: ExportedTrip, language: Language): string {
  const { t, locale } = language;
  const { from, to } = formatTripEnds(day(trip.startDate), day(trip.endDate), locale);
  const places = trip.places.map((place) => `- ${placeLine(place)}`);
  const memories = trip.memories.map((memory) => {
    const mood = MOODS.find((known) => known === memory.mood);
    const details = [
      mood && `${t("memories.field.mood")}: ${t(`mood.${mood}`)}`,
      memory.tags.length > 0 && `${t("memories.field.tags")}: ${memory.tags.map((tag) => tag.name).join(", ")}`,
      memory.photoFiles.length > 0 && `${t("media.title")}: ${memory.photoFiles.join(", ")}`,
    ];
    const heading = [formatDateTime(memory.happenedAt.toISOString(), locale), memory.title, memory.author && t("side.by", { name: memory.author.name })];
    const sides = memory.sides.map(({ name, heart, content }) => joined([t("side.of", { name }), heart && "❤", content], "\n"));
    return joined([joined(heading, "\n"), memory.content, ...sides, joined(details, "\n")]);
  });
  const loved = trip.photos.filter((photo) => photo.lovedBy.length > 0).map((photo) => `- ${photo.file} ${heartsOf(photo.lovedBy)}`);
  return joined([
    titled(trip.title, joined([from, to], " – ")),
    trip.description,
    places.length > 0 && `${t("trips.places")}\n${places.join("\n")}`,
    ...plannerTexts(trip, language),
    ...memories,
    loved.length > 0 && `${t("hearts.photos")}\n${loved.join("\n")}`,
  ]);
}

/** The plan, the packing list and the budget; only those that have something in them. */
function plannerTexts(trip: ExportedTrip, { t, locale }: Language): string[] {
  const plan = trip.plan.map((item) => {
    const when = [item.day ? formatDate(day(item.day)!, locale) : t("planner.noDay"), item.startsAt !== null && formatClock(item.startsAt)];
    return `- ${joined(when, " ")}: ${joined([item.title, item.place?.name, item.note], ", ")}`;
  });
  const packing = trip.packing.map((item) =>
    `- ${joined([item.name, item.carrier?.displayName, item.packed && t("packing.packed")], ", ")}`,
  );
  const inMoney = (amount: number, currency: string) => formatMoney(amount, currency as Currency, locale);
  const budget = trip.budget.map((item) => {
    const money = (amount: number) => inMoney(amount, item.currency);
    const category = BUDGET_CATEGORIES.find((known) => known === item.category);
    return `- ${joined([
      item.name,
      category && t(`budget.category.${category}`),
      item.planned !== null && `${t("budget.planned")} ${money(item.planned)}`,
      item.spent !== null && `${t("budget.spent")} ${money(item.spent)}`,
      whoPaid(t, item),
    ], ", ")}`;
  });
  for (const { from, to, currency, amount } of trip.paybacks) {
    budget.push(`- ${t("budget.payback.gave", { from, to, amount: inMoney(amount, currency) })}`);
  }
  if (budget.length > 0 && trip.satangPer100Yen !== null) {
    budget.push(`- ${t("budget.rate", { baht: formatMoney(trip.satangPer100Yen, "THB", locale) })}`);
  }
  return [
    [t("planner.days"), ...plan],
    [t("planner.packing"), ...packing],
    [t("planner.budget"), ...budget],
  ].filter((lines) => lines.length > 1).map((lines) => lines.join("\n"));
}

/** Written last, when it is known which photos were missing. */
export function readmeText(
  book: ExportedBook,
  { exportedAt, part, missing }: { exportedAt: Date; part: Part; missing: string[] },
  { t, locale }: Language,
): string {
  const blocks = [
    `${t("app.name")}: ${book.name}`,
    t("data.zip.made", { name: book.me, date: formatDate(exportedAt.toISOString(), locale) }),
    part.parts > 1 && t("data.zip.part", { part: part.number, parts: part.parts }),
    t("data.zip.contents", { max: PHOTO_SIDE }),
    t("data.zip.private"),
    missing.length > 0 && `${t("data.zip.missing")}\n${missing.join("\n")}`,
  ];
  return `${UTF8_MARK}${joined(blocks)}\n`;
}
