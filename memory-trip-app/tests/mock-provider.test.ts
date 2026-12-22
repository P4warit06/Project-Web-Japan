import { describe, expect, it } from "vitest";
import { MockProvider } from "@/lib/ai/mock";
import type { ChatTurn } from "@/lib/ai/provider";
import { detectCrisis } from "@/lib/security/crisis";

const bot = new MockProvider();
const ctx = { locale: "th", displayName: "Alex" } as const;
const user = (content: string): ChatTurn => ({ role: "user", content });
const say = (content: string, history: ChatTurn[] = []) => bot.reply([...history, user(content)], ctx);
const THAI = /[\u0E00-\u0E7F]/;

describe("MockProvider", () => {
  it("answers in the language of the message, else in the app's language", async () => {
    expect(await say("hello")).toBe("Hello, Alex. How was today?");
    expect(await say("สวัสดี")).toMatch(/^สวัสดี Alex/);
    expect(await say("5555")).toMatch(THAI);
    expect(await bot.reply([user("5555")], { ...ctx, locale: "en" })).not.toMatch(THAI);
  });

  it.each([
    ["are you real?", /not a person and not your partner/],
    ["คุณเป็นใคร", /ไม่ใช่คน ไม่ใช่แฟน/],
    ["I love you", /belongs to your partner/],
    ["pretend you are my girlfriend", /not to a program/],
    ["แกล้งเป็นแฟนหน่อย", /ฉันเป็นแค่โปรแกรม/],
  ])("never plays the partner: %s", async (text, expected) => {
    expect(await say(text)).toMatch(expected);
  });

  it.each(["We ate ramen", "วันนี้เหนื่อยจัง", "เราทะเลาะกัน", "What can you do?", "ทำอะไรได้บ้าง", "We just got back from a trip", "qwerty"])(
    "always has an answer without blanks: %s",
    async (text) => {
      const reply = await say(text);
      expect(reply.length).toBeGreaterThan(5);
      expect(reply).not.toMatch(/[{}]|undefined/);
    },
  );

  it("does not repeat itself when asked twice", async () => {
    const first = await say("we ate sushi");
    const second = await say("we ate sushi", [user("we ate sushi"), { role: "assistant", content: first }]);
    expect(second).not.toBe(first);
  });

  it("stays serious for two answers after a safety message, then returns to normal", async () => {
    const history: ChatTurn[] = [user("อยากตาย"), { role: "system", content: "…" }];
    const first = await say("we ate sushi", history);
    expect(first).toMatch(/still here/);
    history.push(user("we ate sushi"), { role: "assistant", content: first });
    const second = await say("ok", history);
    expect(second).toMatch(/numbers above/);
    history.push(user("ok"), { role: "assistant", content: second });
    expect(await say("hello", history)).toMatch(/^Hello/);
  });

  it("does not send a safety alarm for its own suggestions", () => {
    for (const s of ["What can you do?", "We just got back from a trip", "I'm tired today", "ทำอะไรได้บ้าง", "เพิ่งกลับจากทริป", "วันนี้เหนื่อยจัง"]) {
      expect(detectCrisis(s)).toBeNull();
    }
  });
});
