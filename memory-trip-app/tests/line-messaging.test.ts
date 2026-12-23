// The two building blocks for LINE: checking its signature and sending a reply.
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { replyText } from "@/lib/line/messaging";
import { isSignedByLine } from "@/lib/line/signature";

describe("isSignedByLine", () => {
  const body = Buffer.from('{"events":[],"x":"สวัสดี 👋"}');
  const signature = createHmac("sha256", "secret").update(body).digest("base64");

  it("accepts the signature of exactly these bytes, made with our secret", () => {
    expect(isSignedByLine(body, signature, "secret")).toBe(true);
    expect(isSignedByLine(body, signature, "Secret")).toBe(false);
    expect(isSignedByLine(Buffer.concat([body, Buffer.from(" ")]), signature, "secret")).toBe(false);
  });

  it("refuses a missing, wrong, too short or too long signature without an error", () => {
    const wrong = createHmac("sha256", "secret").update("other").digest("base64");
    for (const bad of [null, "", "x", "????", wrong, signature.slice(0, -4), signature.slice(0, -1) + "AAAA"]) {
      expect(isSignedByLine(body, bad, "secret")).toBe(false);
    }
  });
});

describe("replyText", () => {
  let line: Mock<(url: string, init: RequestInit) => Promise<Response>>;
  let log: Mock;

  beforeEach(() => {
    line = vi.fn(async () => Response.json({}));
    log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", line);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const answers = (...results: (number | Error)[]) => {
    for (const r of results) {
      if (typeof r === "number") line.mockResolvedValueOnce(new Response(null, { status: r }));
      else line.mockRejectedValueOnce(r);
    }
  };
  const sentText = () => JSON.parse(String(line.mock.calls[0][1].body)).messages[0].text;

  it("sends one text message in LINE's format", async () => {
    expect(await replyText("TOKEN", "REPLY", "สวัสดี")).toBe(true);
    expect(line).toHaveBeenCalledTimes(1);
    const [url, init] = line.mock.calls[0];
    expect(url).toBe("https://api.line.me/v2/bot/message/reply");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer TOKEN" },
      body: '{"replyToken":"REPLY","messages":[{"type":"text","text":"สวัสดี"}]}',
    });
    expect(log).not.toHaveBeenCalled();
  });

  it("cuts a text at LINE's limit, without half an emoji at the end", async () => {
    await replyText("TOKEN", "REPLY", "a".repeat(4999) + "😀 and more");
    expect(sentText()).toHaveLength(5000);
    expect(sentText().isWellFormed()).toBe(true);
  });

  it("tries once more when LINE has a problem or cannot be reached", async () => {
    answers(500, 200);
    expect(await replyText("TOKEN", "REPLY", "hi")).toBe(true);
    answers(new TypeError("fetch failed"), 200);
    await replyText("TOKEN", "REPLY", "hi");
    expect(line).toHaveBeenCalledTimes(4);
    expect(log).not.toHaveBeenCalled();
  });

  it("gives up after the second try and logs the status alone", async () => {
    answers(new TypeError("PRIVATE"), 503);
    expect(await replyText("TOKEN", "REPLY", "hi")).toBe(false);
    answers(500, new TypeError("PRIVATE"));
    await replyText("TOKEN", "REPLY", "hi");
    expect(line).toHaveBeenCalledTimes(4);
    expect(log.mock.calls).toEqual([["line reply: failed:", 503], ["line reply: failed:", "TypeError"]]);
  });

  it("does not repeat a request that LINE refuses", async () => {
    answers(400);
    expect(await replyText("TOKEN", "REPLY", "hi")).toBe(false);
    expect(line).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toEqual([["line reply: failed:", 400]]);
  });

  it("does not wait forever", async () => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    const limit = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => real(20));
    line.mockImplementation((_url, { signal }) => new Promise((_done, fail) => signal!.addEventListener("abort", () => fail(signal!.reason))));
    await replyText("TOKEN", "REPLY", "hi");
    expect(limit.mock.calls).toEqual([[5000], [5000]]);
    expect(log.mock.calls).toEqual([["line reply: failed:", "TimeoutError"]]);
  });
});
