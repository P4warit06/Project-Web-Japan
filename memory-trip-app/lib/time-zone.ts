// "What day is it?" depends on where the person is. The server does not know that, so the browser leaves
// the name of its time zone in a cookie (components/shell/remember-time-zone.tsx).
export const TIME_ZONE_COOKIE = "tz";

/** Until the browser has said it: the app is made for a couple in Thailand. */
const DEFAULT_TIME_ZONE = "Asia/Bangkok";

/** "YYYY-MM-DD": the date on a calendar that hangs in this time zone (an IANA name such as "Asia/Tokyo"). */
export function todayIn(timeZone: string | undefined, now: Date = new Date()): string {
  try {
    return dateIn(timeZone || DEFAULT_TIME_ZONE, now);
  } catch {
    return dateIn(DEFAULT_TIME_ZONE, now); // a cookie can hold anything
  }
}

function dateIn(timeZone: string, now: Date): string {
  const format = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const parts = Object.fromEntries(format.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
