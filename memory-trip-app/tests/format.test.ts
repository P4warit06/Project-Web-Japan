import { afterEach, describe, expect, it } from "vitest";
import { countLabel, formatDays, formatMonthName } from "@/components/format";
import { createT } from "@/lib/i18n";

describe("days in a row", () => {
  // Browsers and Node write the same days with different kinds of spaces.
  const plain = (text: string) => text.replace(/\s/g, " ");
  const home = process.env.TZ;
  afterEach(() => {
    if (home === undefined) delete process.env.TZ;
    else process.env.TZ = home;
  });

  it("says what two days have in common only once", () => {
    expect(plain(formatDays({ first: "2026-04-01", last: "2026-04-10" }, "en"))).toMatch(/^1 ?– ?10 Apr$/);
    expect(plain(formatDays({ first: "2026-04-01", last: "2026-04-10" }, "th"))).toMatch(/^1 ?– ?10 เม\.ย\.$/);
    expect(plain(formatDays({ first: "2026-03-28", last: "2026-04-03" }, "en"))).toBe("28 Mar – 3 Apr");
    expect(plain(formatDays({ first: "2026-03-28", last: "2026-04-03" }, "en", true))).toBe("28 Mar – 3 Apr 2026");
    expect(plain(formatDays({ first: "2026-04-01", last: "2026-04-01" }, "en"))).toBe("1 Apr");
  });

  it("names both years of a trip over New Year, in Thai as well the years of our calendar", () => {
    const days = { first: "2026-12-29", last: "2027-01-03" };
    for (const withYear of [false, true]) {
      expect(plain(formatDays(days, "en", withYear))).toBe("29 Dec 2026 – 3 Jan 2027");
      expect(plain(formatDays(days, "th", withYear))).toBe("29 ธ.ค. 2026 – 3 ม.ค. 2027");
    }
  });

  it("does not move a day, whatever the time zone of the server is", () => {
    for (const zone of ["America/Los_Angeles", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      expect(new Date("2026-04-01").getTimezoneOffset()).not.toBe(0);
      expect(plain(formatDays({ first: "2026-04-01", last: "2026-05-01" }, "en"))).toBe("1 Apr – 1 May");
      expect([formatMonthName("2026-04", "en"), formatMonthName("2026-04", "th")]).toEqual(["April", "เมษายน"]);
    }
  });

  it("counts days away", () => {
    expect([1, 3].map((n) => countLabel(createT("en"), "en", "daysAway", n))).toEqual(["1 day away", "3 days away"]);
    expect(countLabel(createT("th"), "th", "daysAway", 1)).toBe("ไปเที่ยว 1 วัน");
  });
});
