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
import { bordersCookie, MAX_PHOTOS_IN_PART, partBordersFor, readPart, type Part } from "./export-parts";
import { dataJson, memoriesText, readmeText } from "./export-texts";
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

const seeOther = (path: string, more: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store", ...more } });
/** The page has to look again which parts there are. */
const partsChanged = () => seeOther(dataPage("changed"), { "Set-Cookie": bordersCookie(null) });

export async function handleExport(request: Request, deps: ExportDeps): Promise<Response> {
  if (!isSameOrigin(request)) return new Response("Forbidden", { status: 403 });
  const user = await deps.getUser();
  if (!user) return seeOther("/login");

  const actor = { coupleSpaceId: user.coupleSpaceId, userId: user.id };
  try {
    const partsNow = (await partBordersFor(deps.db, user.coupleSpaceId)).length + 1;
    if (!(await deps.limiter(WHOLE_BOOKS_PER_HOUR * partsNow).allow(user.id))) return seeOther(dataPage("too-many"));
    const query = new URL(request.url).searchParams;
    const part = readPart(query);
    if (!part) return partsChanged();

    const [book, locale] = await Promise.all([readBookFor(deps.db, actor), deps.getLocale()]);
    const photos = book.photos.filter(({ createdAt }) => +createdAt >= part.from && +createdAt < part.to);
    if (photos.length > MAX_PHOTOS_IN_PART) return partsChanged(); // many were added since the page was opened

    await recordAudit(deps.db, { ...actor, action: "data.export" });
    const about = { exportedAt: new Date(), part, locale };
    return new Response(makeZip(zipFiles(book, photos, about, deps.storage)), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipName(about)}"`,
        "Cache-Control": "no-store",
        ...(part.parts > 1 && { "Set-Cookie": bordersCookie(query.get("borders")) }),
      },
    });
  } catch (err) {
    console.error("export failed:", describeError(err));
    return seeOther(dataPage("failed"));
  }
}

const partSuffix = ({ number, parts }: Part) => (parts > 1 ? `-part-${number}-of-${parts}` : "");
const zipName = ({ exportedAt, part }: About) => `memory-trip-${exportedAt.toISOString().slice(0, 10)}${partSuffix(part)}.zip`;

/** One file after the other; each photo is read when the one before it is on its way. If the storage
 *  fails, this throws and the download breaks off. The ZIP then lacks the table of contents that
 *  comes at its end, so no program can mistake it for a complete one. */
async function* zipFiles(book: ExportedBook, photos: ExportedBook["photos"], about: About, storage: StorageProvider) {
  const { exportedAt: lastModified, part, locale } = about;
  const language = { t: createT(locale), locale };
  yield { name: "data.json", lastModified, input: dataJson(book, lastModified) };
  yield { name: "memories.txt", lastModified, input: memoriesText(book, language) };

  const missing: string[] = [];
  for (const photo of photos) {
    const input = await storage.get(photo.storageKey);
    if (input) yield { name: photo.file, lastModified: photo.createdAt, input };
    else missing.push(photo.file);
  }
  // Each part keeps its own, also when all are unpacked into one folder: it names what was missing.
  yield { name: `README${partSuffix(part)}.txt`, lastModified, input: readmeText(book, { ...about, missing }, language) };
}
