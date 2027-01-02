// The saved copy of a trip: one HTML page that needs nothing else, no script, no other file, no internet.
import {
  bookingEnds,
  bookingKind,
  countLabel,
  formatClock,
  formatDateTime,
  formatDay,
  formatTripEnds,
  stopLabel,
  tripColorIndex,
} from "@/components/format";
import { stopsOf, type Stop } from "@/features/bookings/days";
import type { BookingDTO } from "@/features/bookings/types";
import { byDay, byOldest } from "@/features/media/taken-at";
import type { MediaDTO } from "@/features/media/types";
import type { MemoryDTO } from "@/features/memories/types";
import type { PackingListDTO } from "@/features/packing/types";
import type { PlaceDTO } from "@/features/places/types";
import { arrangePlan, tripSpan } from "@/features/plan/days";
import type { PlanItemDTO } from "@/features/plan/types";
import type { TFunction } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import type { PictureFile, TripToSave } from "./core";
import { html, type Html } from "./html";
import { PAGE_STYLE } from "./style";
import { COPY_END } from "./types";

export type PageDeps = {
  /** The file of a picture, or null if it is gone. */
  readFile: (key: string) => Promise<Buffer | null>;
  t: TFunction;
  locale: Locale;
  /** For the reader: day and time at which the copy was made. */
  savedAt: string;
};

/** How many pictures are fetched at the same time. One after the other, 200 of them would take too long. */
const AT_ONCE = 8;

type Section = { id: string; title: string; body: () => AsyncGenerator<Html> };

/** In pieces, so that the pictures of a trip are never all in memory. */
export async function* savedPage(
  { trip, plan, packing, bookings, photos: photoFiles, tickets: ticketFiles }: TripToSave,
  { readFile, t, locale, savedAt }: PageDeps,
): AsyncGenerator<string> {
  const shown = new Set(trip.memories.map((memory) => memory.id));
  const ofMemory = (id: string) => trip.media.filter((photo) => photo.memoryId === id).sort(byOldest);
  const loose = trip.media.filter((photo) => !photo.memoryId || !shown.has(photo.memoryId)).sort(byOldest);
  const booked = bookings ?? [];
  const ticketsIn = booked.flatMap((booking) => booking.tickets).filter(({ id }) => ticketFiles.has(id));
  const photosIn = [...trip.memories.flatMap(({ id }) => ofMemory(id)), ...loose];
  // In the order in which the page needs them.
  const pictures = readAhead([...ticketsIn.map(({ id }) => ticketFiles.get(id)), ...photosIn.map(({ id }) => photoFiles.get(id))], (file) =>
    picture(file, readFile),
  );

  async function* photos(list: MediaDTO[], title: string): AsyncGenerator<Html> {
    if (list.length === 0) return;
    yield html`<ul class="photos">`;
    for (const [i, photo] of list.entries()) {
      const src = (await pictures.next()).value;
      if (src) yield html`<li><img src="${src}" width="${photo.width}" height="${photo.height}" alt="${t("media.alt", { title, n: i + 1 })}" decoding="async"></li>`;
    }
    yield html`</ul>`;
  }

  async function* bookingLines(): AsyncGenerator<Html> {
    if (ticketsIn.length > 0) yield html`<p class="soft small">${t("bookings.ticket.bright")}</p>`;
    for (const booking of booked) {
      yield html`<article class="booking" id="${anchorOf(booking)}">${bookingText(booking, t, locale)}`;
      for (const [i, { id, width, height }] of booking.tickets.entries()) {
        const src = ticketFiles.has(id) && (await pictures.next()).value;
        yield src
          ? html`<img class="ticket" src="${src}" width="${width}" height="${height}" alt="${t("bookings.ticket.alt", { title: booking.title, n: i + 1 })}" decoding="async">`
          : html`<p class="soft small">${t("saved.page.noPicture")}</p>`;
      }
      yield html`</article>`;
    }
  }

  const planned = [...(tripSpan(trip) ? stopsOf(booked) : []), ...plan];
  const sections: Section[] = [
    { id: "plan", title: t("planner.days"), body: () => once(planLines(trip, planned, t, locale)), has: planned.length },
    { id: "bookings", title: t("planner.bookings"), body: bookingLines, has: booked.length },
    { id: "packing", title: t("planner.packing"), body: () => once(packingLines(packing, t)), has: packing.items.length },
    { id: "places", title: t("trips.places"), body: () => once(placeLines(trip.places)), has: trip.places.length },
    {
      id: "memories",
      title: t("trips.memories"),
      has: trip.memories.length,
      async *body() {
        yield html`<div class="route">`;
        for (const memory of trip.memories) {
          yield html`<article class="stop memory">${memoryText(memory, t, locale)}`;
          yield* photos(ofMemory(memory.id), memory.title);
          yield html`</article>`;
        }
        yield html`</div>`;
      },
    },
    {
      id: "photos",
      title: t("media.title"),
      has: loose.length,
      async *body() {
        for (const { day, photos: ofDay } of byDay(loose)) {
          yield html`<h3>${day ? formatDay(day, locale, true) : t("media.noDay")}</h3>`;
          yield* photos(ofDay, trip.title);
        }
      },
    },
  ].filter((section) => section.has > 0);

  const isCut = trip.memoryCount > trip.memories.length || photoFiles.size > trip.media.length;
  const withoutRoom = booked.filter((booking) => booking.tickets.some(({ id }) => !ticketFiles.has(id)));
  const { from, to } = formatTripEnds(trip.startDate, trip.endDate, locale);
  yield html`<!doctype html>
<html lang="${locale}" class="line-${tripColorIndex(trip.id)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${trip.title} | ${t("app.name")}</title>
<style>`.text + PAGE_STYLE + html`</style>
</head>
<body>
<div class="copy small">
<p>${t("saved.page.when", { when: savedAt })}</p>
${isCut && html`<p>${t("saved.page.cut", { memories: countLabel(t, locale, "memories", trip.memories.length), photos: countLabel(t, locale, "photos", trip.media.length) })}</p>`}
${!bookings && html`<p>${t("saved.without")}</p>`}
${withoutRoom.length > 0 && html`<p>${t("saved.page.noRoom", { list: withoutRoom.map(({ title }) => title).join(", ") })}</p>`}
<a href="/">${t("saved.page.back")}</a>
</div>
<header class="route">
${from && html`<p class="soft small">${from}</p>`}
<h1 class="stop">${trip.title}</h1>
${trip.description && html`<p class="own soft">${trip.description}</p>`}
${to && html`<p class="soft small">${to}</p>`}
</header>
${sections.length > 1 && html`<nav aria-label="${t("saved.page.jump")}">${sections.map(({ id, title }) => html`<a href="#${id}">${title}</a>`)}</nav>`}
<main>
${sections.length === 0 && html`<p class="soft">${t("plan.emptyDay")}</p>`}`.text;

  for (const { id, title, body } of sections) {
    yield html`<section aria-labelledby="${id}"><h2 id="${id}">${title}</h2>`.text;
    for await (const piece of body()) yield piece.text;
    yield html`</section>
`.text;
  }
  yield `</main>\n</body>\n${COPY_END}`;
}

async function* once(part: Html): AsyncGenerator<Html> {
  yield part;
}

/** Results in the order of the list, with the next few already on their way. */
async function* readAhead<T, R>(list: T[], read: (item: T) => Promise<R>): AsyncGenerator<R, undefined> {
  const started: Promise<R>[] = [];
  for (const item of list) {
    const result = read(item);
    result.catch(() => {}); // it is reported when its turn comes, if anybody still waits for it by then
    started.push(result);
    if (started.length === AT_ONCE) yield await started.shift()!;
  }
  for (const result of started) yield await result;
}

async function picture(file: PictureFile | undefined, readFile: PageDeps["readFile"]): Promise<string | null> {
  const data = file && (await readFile(file.key));
  return data ? `data:${file.mimeType};base64,${data.toString("base64")}` : null;
}

const anchorOf = ({ id }: BookingDTO) => `booking-${id}`;

const isStop = (line: Stop | PlanItemDTO): line is Stop => "booking" in line;

function planLines(trip: TripToSave["trip"], planned: (Stop | PlanItemDTO)[], t: TFunction, locale: Locale): Html {
  const { days, outside, ideas } = arrangePlan(trip, planned, "");
  const what = (line: Stop | PlanItemDTO) =>
    isStop(line)
      ? html`<p class="own"><a href="#${anchorOf(line.booking)}">${line.booking.title}</a></p><p class="soft small">${stopLabel(t, line)}</p>`
      : html`<p class="own">${line.title}</p>${
          line.place && html`<p>${line.place.name}</p>${line.place.address && html`<p class="soft small">${line.place.address}</p>`}`
        }${line.note && html`<p class="own soft small">${line.note}</p>`}`;
  const lines = (list: (Stop | PlanItemDTO)[], withDay = false) => html`<ol class="plan">${list.map(
    (line) => html`<li><time>${line.startsAt !== null && formatClock(line.startsAt)}</time><div>${
      withDay && html`<p class="soft small">${formatDay(line.day!, locale, true)}</p>`
    }${what(line)}</div></li>`,
  )}</ol>`;
  const [booked, others] = [outside.filter(isStop), outside.filter((line) => !isStop(line))];
  return html`${booked.length > 0 && html`<h3>${t("plan.booked")}</h3>${lines(booked, true)}`}<div class="route">${days
    .filter((day) => day.items.length > 0)
    .map(({ day, number, items: ofDay }) => html`<h3 class="stop">${t("book.day", { n: number })}, ${formatDay(day, locale)}</h3>${lines(ofDay)}`)}</div>${
    others.length > 0 && html`<h3>${t("plan.outside")}</h3>${lines(others, true)}`
  }${ideas.length > 0 && html`<h3>${t("plan.ideas")}</h3>${lines(ideas)}`}`;
}

function bookingText(booking: BookingDTO, t: TFunction, locale: Locale): Html {
  const { kind, title, number, address, note } = booking;
  return html`<h3 class="own title">${title}</h3><p class="soft small">${bookingKind(t, kind)}</p>${bookingEnds(t, booking).map(
    ({ label, day, time }) => html`<p><span class="soft small">${label}</span> ${formatDay(day, locale, true)} <b>${time}</b></p>`,
  )}${number && html`<p class="soft small">${t("bookings.field.number")}</p><p class="number">${number}</p>`}${address && html`<p>${address}</p>`}${
    note && html`<p class="own soft small">${note}</p>`
  }`;
}

function packingLines({ items, people }: PackingListDTO, t: TFunction): Html {
  const nameOf = new Map(people.map(({ id, name }) => [id, name]));
  const packed = items.filter((item) => item.packed).length;
  return html`<p class="soft small">${t("packing.progress", { packed, total: items.length })}</p><ul class="packing">${items.map(
    (item) => html`<li${item.packed && html` class="packed"`}><span class="box" aria-hidden="true"></span><span class="name">${item.name}${
      item.packed && html`<span class="sr">, ${t("packing.packed")}</span>`
    }</span><span class="soft small">${item.carrierId && nameOf.get(item.carrierId)}</span></li>`,
  )}</ul>`;
}

const placeLines = (places: PlaceDTO[]): Html =>
  html`<ul class="places">${places.map(
    ({ name, address, note }) => html`<li><p class="own">${name}</p>${address && html`<p>${address}</p>`}${note && html`<p class="own soft small">${note}</p>`}</li>`,
  )}</ul>`;

function memoryText({ title, content, happenedAt, author, sides }: MemoryDTO, t: TFunction, locale: Locale): Html {
  return html`<p class="soft small">${formatDateTime(happenedAt, locale)}</p><h3 class="own title">${title}</h3>${
    author && html`<p class="soft small">${t("side.by", { name: author.name })}</p>`
  }<p class="own">${content}</p>${sides.map(
    (side) => html`<h4>${side.content ? t("side.of", { name: side.name }) : side.name}${side.heart && html` <span role="img" aria-label="${t("side.heart")}">♥</span>`}</h4>${
      side.content && html`<p class="own">${side.content}</p>`
    }`,
  )}`;
}
