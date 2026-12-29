// "Today" for the person who looks at the page, not for the server.
import { describe, expect, it } from "vitest";
import { formatClock, formatMoney } from "@/components/format";
import { todayIn } from "@/lib/time-zone";

describe("today", () => {
  const evening = new Date("2026-12-31T16:30:00Z");

  it("is the date on the calendar there", () => {
    expect(todayIn("Asia/Bangkok", evening)).toBe("2026-12-31"); // 23:30
    expect(todayIn("Asia/Tokyo", evening)).toBe("2027-01-01"); // 01:30
    expect(todayIn("America/Los_Angeles", new Date("2028-03-01T05:00:00Z"))).toBe("2028-02-29");
  });

  it.each([undefined, "", "Mars/Base", "'; DROP TABLE", "x".repeat(4000)])("falls back to Thailand for %j", (zone) => {
    expect(todayIn(zone, evening)).toBe("2026-12-31");
  });
});

describe("the clock and money of the planner", () => {
  it("writes minutes after midnight as a time", () => {
    expect([0, 570, 1439].map(formatClock)).toEqual(["00:00", "09:30", "23:59"]);
  });

  it("writes yen without and baht with decimals only where there are some", () => {
    expect(formatMoney(1200, "JPY", "en")).toBe("¥1,200");
    expect(formatMoney(35000, "THB", "en")).toBe("฿350");
    expect(formatMoney(35050, "THB", "en")).toBe("฿350.50");
    expect([formatMoney(1200, "JPY", "th"), formatMoney(35050, "THB", "th")]).toEqual(["¥1,200", "฿350.50"]);
  });
});
