// POST /api/export, written as a plain function with injected dependencies so it can be tested
// without Next.js. The browser gets here with a normal form, not with fetch: only then does it
// write the ZIP to the disk while it arrives, instead of keeping all of it in memory. So a refusal
// is a redirect back to the page, which shows a message (components/privacy/data-message.tsx).
import { makeZip } from "client-zip";
import { recordAudit } from "@/features/audit/core";
import type { CurrentUser } from "@/features/auth/dal";
import type { Db } from "@/lib/db-client";
import { createT } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { describeError } from "@/lib/security/error-report";
import { isSameOrigin } from "@/lib/security/origin";
import type { RateLimiter } from "@/lib/security/rate-limit";
import type { StorageProvider } from "@/lib/storage/types";
import { readBookFor, type ExportedBook } from "./export-data";
import { blockOf, blocksFor, PHOTOS_PER_PART, type Part } from "./export-parts";
import { bookingsText, dataJson, lettersText, memoriesText, readmeText } from "./export-texts";
import { dataPage } from "./types";

export type ExportDeps = {
  getUser: () => Promise<CurrentUser | null>;
  getLocale: () => Promise<Locale>;
  db: Db;
  storage: StorageProvider;
  /** Lets so many downloads through per person and hour. */
  limiter: (limit: number) => RateLimiter;
};

const WHOLE_BOOKS_PER_HOUR = 5;

type About = { exportedAt: Date; part: Part; locale: Locale };

const seeOther = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

export async function handleExport(request: Request, deps: ExportDeps): Promise<Response> {
  if (!isSameOrigin(request)) return new Response("Forbidden", { status: 403 });
  const user = await deps.getUser();
  if (!user) return seeOther("/login");

  const actor = { coupleSpaceId: user.coupleSpaceId, userId: user.id };
  try {
    const partsNow = Math.max(1, (await blocksFor(deps.db, user.coupleSpaceId)).length);
    if (!(await deps.limiter(WHOLE_BOOKS_PER_HOUR * partsNow).allow(user.id))) return seeOther(dataPage("too-many"));

    const [book, locale] = await Promise.all([readBookFor(deps.db, actor), deps.getLocale()]);
    const asked = new URL(request.url).searchParams.get("block"); // null: the button for the whole book
    const blocks = [...new Set(book.photos.map(blockOf))].sort((a, b) => a - b);
    const block = blocks.findIndex((known) => String(known) === asked);
    // The page was opened when there were fewer photos, or when this part still had some.
    if (asked === null ? book.photos.length > PHOTOS_PER_PART : block === -1) return seeOther(dataPage("changed"));
    const photos = asked === null ? book.photos : book.photos.filter((photo) => String(blockOf(photo)) === asked);
    const part = asked === null ? { number: 1, parts: 1 } : { number: block + 1, parts: blocks.length };

    await recordAudit(deps.db, { ...actor, action: "data.export" });
    const about = { exportedAt: new Date(), part, locale };
    return new Response(makeZip(zipFiles(book, photos, about, deps.storage)), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipName(about)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("export failed:", describeError(err));
    return seeOther(dataPage("failed"));
  }
}

const partSuffix = ({ number, parts }: Part) => (parts > 1 ? `-part-${number}-of-${parts}` : "");
const zipName = ({ exportedAt, part }: About) => `memory-trip-${exportedAt.toISOString().slice(0, 10)}${partSuffix(part)}.zip`;

/** One file after the other; each picture is read when the one before it is on its way. If the storage
 *  fails, this throws and the download breaks off. The ZIP then lacks the table of contents that
 *  comes at its end, so no program can mistake it for a complete one. The pictures of tickets are few,
 *  so all of them are in the last part. */
async function* zipFiles(book: ExportedBook, photos: ExportedBook["photos"], about: About, storage: StorageProvider) {
  const { exportedAt: lastModified, part, locale } = about;
  const language = { t: createT(locale), locale };
  yield { name: "data.json", lastModified, input: dataJson(book, lastModified) };
  yield { name: "memories.txt", lastModified, input: memoriesText(book, language) };
  if (book.trips.some((trip) => trip.bookings.length > 0)) yield { name: "bookings.txt", lastModified, input: bookingsText(book, language) };
  if (book.letters.length > 0) yield { name: "letters.txt", lastModified, input: lettersText(book, language) };

  const missing: string[] = [];
  for (const { file: name, storageKey, createdAt } of [...photos, ...(part.number === part.parts ? book.tickets : [])]) {
    const input = await storage.get(storageKey);
    if (input) yield { name, lastModified: createdAt, input };
    else missing.push(name);
  }
  // Each part keeps its own, also when all are unpacked into one folder: it names what was missing.
  yield { name: `README${partSuffix(part)}.txt`, lastModified, input: readmeText(book, { ...about, missing }, language) };
}
