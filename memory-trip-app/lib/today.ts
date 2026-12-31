import "server-only";
import { cookies } from "next/headers";
import { TIME_ZONE_COOKIE, knownTimeZone, todayIn } from "./time-zone";

/** Today for the person who looks at the page, as "YYYY-MM-DD". Compare it with a trip's dates or the first ten
 *  characters of a memory's `happenedAt`: those are what the calendar showed there, without a time zone. */
export async function getToday(): Promise<string> {
  return todayIn((await cookies()).get(TIME_ZONE_COOKIE)?.value);
}

/** Where the person who looks at the page is, as an IANA name. */
export async function getTimeZone(): Promise<string> {
  return knownTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
}
