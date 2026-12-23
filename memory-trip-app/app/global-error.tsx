"use client";

import { buttonClass } from "@/components/ui/button";
import { messages } from "@/lib/i18n";

/** The last resort, for when even the frame of the page fails (the database is down, for example). Nobody
 *  knows the reader's language at that point, so it speaks both. Next.js has a page for this too, but it is
 *  styled with a <style> element, which our Content-Security-Policy blocks.
 *  globals.css is already there from the layout; importing it here too would split it for every page.
 *  Docs: https://nextjs.org/docs/app/api-reference/file-conventions/error#global-error */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const { th, en } = messages;
  return (
    <html lang="th">
      <title>{`${th["error.title"]} / ${en["error.title"]}`}</title>
      <body className="min-h-full font-sans">
        <main role="alert" className="mx-auto max-w-[42rem] px-4 py-16">
          <h1 className="voice mb-4 text-[1.75rem] leading-[1.35] font-semibold">
            {th["error.title"]} <span lang="en" className="block">{en["error.title"]}</span>
          </h1>
          <p className="text-soft">{th["error.body"]}</p>
          <p lang="en" className="mb-6 text-soft">{en["error.body"]}</p>
          <button type="button" className={buttonClass("primary")} onClick={() => window.location.reload()}>
            {th["error.retry"]} / <span lang="en">{en["error.retry"]}</span>
          </button>
          {/* The same number is in the server's log. */}
          {error.digest && <p className="mt-10 text-sm text-soft">{error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
