// Asking LINE about an ID token: what we send, and that we never believe an answer that does not fit.
import { describe, expect, it, vi } from "vitest";
import { checkIdToken } from "@/lib/line/id-token";
import { lineLoginConfig } from "@/features/auth/line-config";
import { CHANNEL_ID, LIFF_ID, claims, lineId } from "./support/line";

const answer = (body: unknown, status = 200) => async () =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const check = (fetcher: () => Promise<Response>) => checkIdToken("token", CHANNEL_ID, fetcher as typeof fetch);
const invalid = { ok: false, reason: "invalid" };
const unreachable = { ok: false, reason: "unreachable" };

describe("checkIdToken", () => {
  it("asks LINE's verify endpoint, with the token in the body and never in the address", async () => {
    const fetcher = vi.fn(answer(claims(lineId(1), "Mali")));
    expect(await check(fetcher)).toEqual({ ok: true, person: { lineUserId: lineId(1), name: "Mali" } });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.line.me/oauth2/v2.1/verify");
    expect(init.method).toBe("POST");
    expect(String(init.body)).toBe(`id_token=token&client_id=${CHANNEL_ID}`);
    expect(init.signal).toBeInstanceOf(AbortSignal); // the time limit
  });

  it("refuses what LINE refuses", async () => {
    expect(await check(answer({ error: "invalid_request", error_description: "IdToken expired." }, 400))).toEqual(invalid);
  });

  it("checks the answer itself too: issuer, channel, time and the form of the user ID", async () => {
    const good = claims(lineId(1));
    const wrong = [
      { ...good, iss: "https://evil.example" },
      { ...good, aud: "9999999999" },
      { ...good, exp: Math.floor(Date.now() / 1000) - 1 },
      { ...good, exp: undefined },
      { ...good, sub: "admin" },
      { ...good, sub: `${lineId(1)}0` },
      { ...good, sub: undefined },
      {},
      null,
    ];
    for (const body of wrong) expect(await check(answer(body)), JSON.stringify(body)).toEqual(invalid);
  });

  it("says so when LINE does not answer properly", async () => {
    const down = [
      answer("", 500),
      answer("", 503),
      answer("", 429),
      answer("<html>maintenance</html>"),
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.reject(new DOMException("too slow", "TimeoutError")),
    ];
    for (const fetcher of down) expect(await check(fetcher)).toEqual(unreachable);
  });
});

describe("lineLoginConfig", () => {
  const env = (LINE_CHANNEL_ID?: string, LINE_LIFF_ID?: string) => ({ LINE_CHANNEL_ID, LINE_LIFF_ID }) as unknown as NodeJS.ProcessEnv;

  it("needs both values, and a LIFF app of exactly that channel", () => {
    expect(lineLoginConfig(env(CHANNEL_ID, ` ${LIFF_ID} `))).toEqual({ channelId: CHANNEL_ID, liffId: LIFF_ID });
    for (const [channel, liff] of [["", ""], [CHANNEL_ID, ""], ["", LIFF_ID], ["9999999999", LIFF_ID], ["123", LIFF_ID], [undefined, undefined]]) {
      expect(lineLoginConfig(env(channel, liff))).toBeNull();
    }
  });
});
