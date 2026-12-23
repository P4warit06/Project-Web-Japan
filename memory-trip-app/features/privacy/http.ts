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
import { partsFor, PHOTOS_PER_PART, readBookFor, type ExportedBook } from "./export-data";
import { dataJson, memoriesText, readmeText } from "./export-texts";
import { dataPage } from "./types";

export type ExportDeps = {
  getUser: () => Promise<CurrentUser | null>;
  getLocale: () => Promise<Locale>;
  db: Db;
  storage: StorageProvider;
  limiter: RateLimiter;
};

type About = { exportedAt: Date; part: number; parts: number; locale: Locale };

const seeOther = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

export async function handleExport(request: Request, deps: ExportDeps): Promise<Response> {
  if (!isSameOrigin(request)) return new Response("Forbidden", { status: 403 });
  const user = await deps.getUser();
  if (!user) return seeOther("/login");
  if (!(await deps.limiter.allow(user.id))) return seeOther(dataPage("too-many"));

  const actor = { coupleSpaceId: user.coupleSpaceId, userId: user.id };
  try {
    const [book, locale] = await Promise.all([readBookFor(deps.db, actor), deps.getLocale()]);
    const parts = partsFor(book.photos.length);
    const part = Number(new URL(request.url).searchParams.get("part") ?? 1);
    if (!Number.isInteger(part) || part < 1 || part > parts) return seeOther(dataPage("changed"));

    await recordAudit(deps.db, { ...actor, action: "data.export" });
    const about = { exportedAt: new Date(), part, parts, locale };
    return new Response(makeZip(zipFiles(book, about, deps.storage)), {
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

const zipName = ({ exportedAt, part, parts }: About) =>
  `memory-trip-${exportedAt.toISOString().slice(0, 10)}${parts > 1 ? `-part-${part}-of-${parts}` : ""}.zip`;

/** One file after the other; each photo is read when the one before it is on its way. If the storage
 *  fails, this throws and the download breaks off. The ZIP then lacks the table of contents that
 *  comes at its end, so no program can mistake it for a complete one. */
async function* zipFiles(book: ExportedBook, about: About, storage: StorageProvider) {
  const { exportedAt: lastModified, part, locale } = about;
  const language = { t: createT(locale), locale };
  yield { name: "data.json", lastModified, input: dataJson(book, lastModified) };
  yield { name: "memories.txt", lastModified, input: memoriesText(book, language) };

  const missing: string[] = [];
  for (const photo of book.photos.slice((part - 1) * PHOTOS_PER_PART, part * PHOTOS_PER_PART)) {
    const input = await storage.get(photo.storageKey);
    if (input) yield { name: photo.file, lastModified: photo.createdAt, input };
    else missing.push(photo.file);
  }
  yield { name: "README.txt", lastModified, input: readmeText(book, { ...about, missing }, language) };
}
