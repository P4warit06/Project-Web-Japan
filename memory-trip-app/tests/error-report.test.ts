import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestError, register } from "@/instrumentation";
import { Prisma } from "@/app/generated/prisma/client";
import { describeError, requestErrorLine, withoutDetails } from "@/lib/security/error-report";

const SECRET = "Anna's trip token=s3cr3t";

/** Everything the wrapped console.error passes on, as one text. */
function printed(...values: unknown[]): string {
  const print = vi.fn();
  withoutDetails(print)(...values);
  return print.mock.calls[0].join(" ");
}

describe("what the log says about an error", () => {
  it("keeps the kind, a known code and the digest", () => {
    const error = Object.assign(new Prisma.PrismaClientKnownRequestError(SECRET, { code: "P2002", clientVersion: "7", meta: { target: SECRET } }), { digest: "1904029139" });
    expect(describeError(error)).toBe("PrismaClientKnownRequestError P2002 1904029139");
    expect(describeError(Object.assign(new Error(SECRET), { code: "ECONNREFUSED" }))).toBe("Error ECONNREFUSED");
  });

  it("drops codes, digests and names that do not look like one", () => {
    const error = Object.assign(new Error(SECRET), { name: "Anna B", code: "4/0AbCdEf-line-code", digest: "NEXT_REDIRECT;replace;/login?code=x;307;" });
    expect(describeError(error)).toBe("Error");
    for (const thrown of [SECRET, { message: SECRET }, null, undefined]) expect(describeError(thrown)).toBe("unknown error");
  });

  it("prints where it happened, without the message, cause or extra fields", () => {
    const error = Object.assign(new TypeError(`${SECRET}\n    at Anna's house`, { cause: new Error(SECRET) }), { meta: { title: SECRET } });
    const text = printed("⨯", error);
    expect(text).toMatch(/^⨯ TypeError\n\s+at .*error-report\.test\.ts/);
    expect(text).not.toMatch(/Anna|s3cr3t/);
    expect(text.split("\n").length).toBeLessThanOrEqual(6);
  });

  it("prints no places when the message was changed afterwards", () => {
    const error = new Error(`first\n    at Anna's house`);
    void error.stack; // Node.js writes the text of the stack when it is first read
    error.message = "second";
    expect(printed(error)).toBe("Error");
  });

  it("hides objects that are not errors, and leaves plain text alone", () => {
    expect(printed("media:", 2, { title: SECRET })).toBe("media: 2 unknown error");
  });

  it("reports a request as one line with the pattern of the route", () => {
    const route = { routePath: "/(liff)/trips/[tripId]/page", routeType: "render" };
    expect(requestErrorLine(new Error(SECRET), "GET", route)).toBe("request failed: GET /(liff)/trips/[tripId]/page (render) Error");
  });
});

describe("instrumentation", () => {
  const original = console.error;
  afterEach(() => {
    vi.unstubAllEnvs();
    console.error = original;
  });

  it("uses neither the address nor the headers of the request", () => {
    const print = (console.error = vi.fn());
    const request = { path: "/login?code=s3cr3t", method: "GET", headers: { cookie: "session=s3cr3t" } };
    void onRequestError(new Error(SECRET), request, { routerKind: "App Router", routePath: "/login/page", routeType: "render" } as Parameters<typeof onRequestError>[2]);
    expect(print.mock.calls).toEqual([["request failed: GET /login/page (render) Error"]]);
  });

  it("hides details in production only", () => {
    const print = (console.error = vi.fn());
    register();
    expect(console.error).toBe(print);
    vi.stubEnv("NODE_ENV", "production");
    register();
    console.error(new Error(SECRET));
    expect(print.mock.calls.flat().join()).not.toContain("Anna");
  });
});
