"use client";

import { useEffect } from "react";
import { buttonClass } from "@/components/ui/button";
import { useT } from "@/components/i18n/locale-provider";

/** Already signed in. The browser moves on by itself, not the server: a server redirect would carry
 *  what LINE puts behind the "#" of the address along to the next page. */
export function GoHome() {
  const t = useT();
  useEffect(() => location.replace("/"), []);
  return (
    // A full load on purpose, like the line above.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href="/" className={buttonClass("primary", "w-full")}>
      {t("login.open")}
    </a>
  );
}
