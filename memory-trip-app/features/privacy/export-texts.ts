// The three text files in the ZIP. Every field is named here one by one, so ids and storage keys
// stay out.
import { formatDate, formatDateTime, formatTripEnds } from "@/components/format";
import { FULL_MAX_SIDE } from "@/features/media/image";
import { MOODS } from "@/features/memories/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import type { ExportedBook } from "./export-data";
import type { Part } from "./export-parts";

type Language = { t: TFunction; locale: Locale };

const UTF8_MARK = "\uFEFF"; // without it, some phones and Windows programs show Thai as garbage
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
const joined = (parts: (string | null | false | undefined)[], separator = "\n\n") => parts.filter(Boolean).join(separator);

/** For programs. The times of memories are local times as typed, so they carry no time zone. */
export function dataJson(book: ExportedBook, exportedAt: Date): string {
  const speaker: Record<string, string> = { user: "you", assistant: "bot", system: "safety message" };
  const data = {
    exportedAt: exportedAt.toISOString(),
    book: book.name,
    people: book.people,
    trips: book.trips.map(({ title, description, startDate, endDate, places, memories, photos }) => ({
      title,
      description,
      startDate: day(startDate),
      endDate: day(endDate),
      places,
      memories: memories.map((memory) => ({
        title: memory.title,
        content: memory.content,
        happenedAt: memory.happenedAt.toISOString().slice(0, 16),
        mood: memory.mood,
        tags: memory.tags.map((tag) => tag.name),
        photos: memory.photoFiles,
      })),
      photos: photos.map(({ file, createdAt, width, height }) => ({ file, addedAt: createdAt.toISOString(), width, height })),
    })),
    onlyYours: {
      chat: book.chat.map(({ role, content, createdAt }) => ({ from: speaker[role] ?? role, text: content, at: createdAt.toISOString() })),
      chatbot: book.chatbot,
    },
  };
  return JSON.stringify(data, null, 2);
}

/** For people: trips, places and memories in the order they happened. */
export function memoriesText(book: ExportedBook, language: Language): string {
  const trips = book.trips.map((trip) => tripText(trip, language));
  return `${UTF8_MARK}${joined([`${book.name}\n${book.people.join(", ")}`, ...trips])}\n`;
}

function tripText(trip: ExportedBook["trips"][number], { t, locale }: Language): string {
  const { from, to } = formatTripEnds(day(trip.startDate), day(trip.endDate), locale);
  const places = trip.places.map((place) => `- ${joined([place.name, place.address, place.note], ", ")}`);
  const memories = trip.memories.map((memory) => {
    const mood = MOODS.find((known) => known === memory.mood);
    const details = [
      mood && `${t("memories.field.mood")}: ${t(`mood.${mood}`)}`,
      memory.tags.length > 0 && `${t("memories.field.tags")}: ${memory.tags.map((tag) => tag.name).join(", ")}`,
      memory.photoFiles.length > 0 && `${t("media.title")}: ${memory.photoFiles.join(", ")}`,
    ];
    const heading = `${formatDateTime(memory.happenedAt.toISOString(), locale)}\n${memory.title}`;
    return joined([heading, memory.content, joined(details, "\n")]);
  });
  return joined([
    joined(["=".repeat(40), trip.title, joined([from, to], " – ")], "\n"),
    trip.description,
    places.length > 0 && `${t("trips.places")}\n${places.join("\n")}`,
    ...memories,
  ]);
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
    t("data.zip.contents", { max: FULL_MAX_SIDE }),
    t("data.zip.private"),
    missing.length > 0 && `${t("data.zip.missing")}\n${missing.join("\n")}`,
  ];
  return `${UTF8_MARK}${joined(blocks)}\n`;
}
