"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { TIME_ZONE_COOKIE } from "@/lib/time-zone";

const YEAR = 60 * 60 * 24 * 365;

/** Tells the server in which time zone this browser is, so that "today" is right (lib/today.ts). Shows nothing.
 *  The page is asked for again only when the zone is new: on the first visit, and after a flight. */
export function RememberTimeZone() {
  const router = useRouter();
  useEffect(() => {
    const cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
    if (document.cookie.split("; ").includes(cookie)) return;
    document.cookie = `${cookie}; path=/; max-age=${YEAR}; samesite=lax`;
    if (document.cookie.split("; ").includes(cookie)) router.refresh(); // not when cookies are blocked
  }, [router]);
  return null;
}
