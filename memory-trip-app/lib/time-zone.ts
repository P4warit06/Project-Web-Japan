// "What day is it?" depends on where the person is. The server does not know that, so the browser leaves
// the name of its time zone in a cookie (components/shell/remember-time-zone.tsx).
export const TIME_ZONE_COOKIE = "tz";

/** Until the browser has said it: the app is made for a couple in Thailand. */
const DEFAULT_TIME_ZONE = "Asia/Bangkok";

/** What the cookie says if it is a time zone (an IANA name such as "Asia/Tokyo"). A cookie can hold anything. */
export function knownTimeZone(timeZone: string | undefined): string {
  try {
    if (timeZone) return new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
  } catch {}
  return DEFAULT_TIME_ZONE;
}

/** "YYYY-MM-DD": the date on a calendar that hangs in this time zone. */
export function todayIn(cookie: string | undefined, now: Date = new Date()): string {
  const timeZone = knownTimeZone(cookie);
  const format = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const parts = Object.fromEntries(format.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The moment when a day ("YYYY-MM-DD") begins where this time zone is. That is not always 00:00: where summer time
 *  starts at midnight, the day begins at 01:00. So this looks for the first minute that has the date. */
export function startOfDay(day: string, timeZone: string): Date {
  const utc = Date.parse(day);
  // No clock on earth is more than 14 hours ahead of UTC, or more than 12 behind it.
  let before = utc - 15 * HOUR;
  let begun = utc + 13 * HOUR;
  while (begun - before > MINUTE) {
    const between = before + Math.floor((begun - before) / MINUTE / 2) * MINUTE;
    if (todayIn(timeZone, new Date(between)) < day) before = between;
    else begun = between;
  }
  return new Date(begun);
}
