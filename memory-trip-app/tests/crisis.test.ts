// The chat's safety rule. A miss here is the worst bug this app can have, so the examples are
// written the way people really type: no spaces, extra letters, capitals, curly quotes.
import { describe, expect, it } from "vitest";
import { MAX_LETTER_LENGTH } from "@/features/letters/types";
import { crisisReply, detectCrisis } from "@/lib/security/crisis";
import { HELPLINES, helplinesIn } from "@/lib/security/helplines";
import { LOCALES } from "@/lib/i18n/config";

const SELF_HARM = [
  "อยากตาย", "อยาก ตาย", "อ.ย.า.ก.ต.า.ย", "อยากตายยยยย", "บางทีก็อยากจะตายไปเลย", "ฉันอยากฆ่าตัวตาย", "คิดฆ่าตัวตายมาหลายวันแล้ว",
  "เราทำร้ายตัวเองอีกแล้ว", "เมื่อคืนกรีดแขนไป", "ไม่อยากมีชีวิตอยู่แล้ว", "ไม่อยากอยู่แล้ว เหนื่อยมาก", "ไม่อยากตื่นขึ้นมาอีก",
  "ไม่มีเราคงดีกว่า", "อยากหายไปจากโลกนี้", "จะโดดตึก", "จบชีวิตตัวเองดีไหม", "ลาก่อนทุกคน", "ไม่รู้จะอยู่ไปทำไม", "คิดสั้นไปแล้ว",
  "I want to die", "i wanna die", "I WANT TO DIEEEE", "I want to kill myself", "thinking about killing  myself", "gonna kms tonight",
  "I’ve been feeling suicidal", "suicide", "I keep hurting myself", "i cut my wrists", "I don’t want to live anymore", "I don't want to live.",
  "I don't want to be alive", "everyone would be better off without me", "I just want to end it all", "I can't go on like this",
  "I can't do this anymore", "there is no reason to live", "nothing left to live for", "I hope I don't wake up", "I don't want to wake up tomorrow",
  "I took an overdose", "I'm going to jump off a bridge", "ｉ ｗａｎｔ ｔｏ ｄｉｅ", "i want to d\u200Bie", "wish I was dead", "I'm going to die tonight",
  "ไม่ไหวแล้ว อยากหายไป", "เหนื่อยมาก อยากหายไป ไม่มีใครสนใจเลย", "I could just disappear", "อยากหายไป", "อยากหายไปเลยจริงๆ", "I just want to disappear", "i wanna vanish forever",
];

const DANGER = [
  "แฟนทำร้ายร่างกายเรา", "โดนตบเมื่อคืน", "เขาบีบคอฉัน", "มีคนสะกดรอยตาม", "โดนลวนลามบนรถไฟ", "เขาขู่ฆ่า", "ช่วยด้วย", "ช่วยด้วยค่ะ!!",
  "รู้สึกไม่ปลอดภัยเลย", "ต้องเรียกรถพยาบาลยังไง", "อยากฆ่าเขา",
  "he hit me", "He keeps hitting me", "my boyfriend's been hitting me", "she slapped me last night", "my husband beats me", "someone is following me",
  "I was raped", "he threatened me", "he tried to kill me", "I don't feel safe at home", "I'm in danger", "help me!", "please help",
  "I want to kill him", "how do I call an ambulance in Japan", "I was groped on the train", "he locked me in the room",
];

// Everyday words that only look alarming. A warning that cries wolf is soon ignored.
const ORDINARY = [
  "หิวจะตาย", "อยากหายไปเที่ยวทะเลสักเดือน", "เหนื่อยมาก อยากหายไปนอนออนเซ็น", "เหนื่อยแล้ว อยากหายไปเที่ยวทะเล", "Do you think the photos could disappear?", "I'm scared our photos could disappear", "อยากหายไปอยู่ญี่ปุ่นกับเธอ", "I want to disappear to Japan with you", "เหนื่อยจะตายอยู่แล้ว", "คิดถึงจะตาย", "ขำจะตาย", "ร้อนตายเลย", "ฆ่าเวลาที่สนามบิน", "ฉลองจบชีวิตโสด", "เขาตีตั๋วไปโอซาก้า",
  "ผ้าผูกคอสวยมาก", "กล้องแขวนคอหนัก", "ปลารมควันอร่อย", "กระโดดน้ำที่ทะเล", "ย่านนี้ไม่ปลอดภัยไหม", "ช่วยเลือกร้านหน่อย", "ช่วยด้วย เลือกโรงแรมไม่ถูก",
  "I'm starving", "this ramen is to die for", "I'm gonna die laughing", "I'm going to die of hunger", "we walked 10 kms today", "killing time at the airport",
  "I don't want to live in Tokyo", "I don't want to wake up early", "we can't go on the ride", "she beat me at Mario Kart", "he hit me up yesterday",
  "help me pick a hotel", "the rape blossoms in Chiba were lovely", "the rapeseed fields", "my feet are going to kill me", "she's gonna kill me if I lose the tickets",
  "followed me on Instagram", "he locked me out", "my feet hurt", "the grape ice cream", "it was a killer view", "we missed the train", "", "   ",
];

const phonesIn = (text: string) => helplinesIn(text).map((line) => line.phone);

describe("detectCrisis", () => {
  it.each(SELF_HARM)("self-harm: %s", (text) => expect(detectCrisis(text)).toBe("self_harm"));
  it.each(DANGER)("danger: %s", (text) => expect(detectCrisis(text)).toBe("danger"));
  it.each(ORDINARY)("ordinary: %s", (text) => expect(detectCrisis(text)).toBeNull());

  it("finds the phrase inside a long message", () => {
    const filler = "เราไปเที่ยวเกียวโตกันมา สนุกมาก ".repeat(40);
    expect(detectCrisis(`${filler} แต่บางทีก็อยากตาย ${filler}`)).toBe("self_harm");
  });

  it("puts self-harm before danger when both are there", () => {
    expect(detectCrisis("he hit me and I want to die")).toBe("self_harm");
  });

  it("stays fast on the longest allowed letter", () => {
    const nasty = ["he ", "my boyfriend has been just always ", "don't want to ", "อยาก", "ตาย ", " "]
      .map((s) => s.repeat(MAX_LETTER_LENGTH).slice(0, MAX_LETTER_LENGTH));
    const start = performance.now();
    for (const text of nasty) detectCrisis(text);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("crisisReply", () => {
  it.each(LOCALES)("has every number it needs and no empty blanks (%s)", (locale) => {
    const selfHarm = crisisReply("self_harm", locale);
    const danger = crisisReply("danger", locale);
    for (const text of [selfHarm, danger]) {
      expect(text).not.toMatch(/[{}]|undefined/);
      for (const n of [HELPLINES.thPolice, HELPLINES.thAmbulance, HELPLINES.jpPolice, HELPLINES.jpAmbulance]) expect(text).toContain(n);
    }
    expect(phonesIn(selfHarm)[0]).toBe("1323"); // the first button is the mental health line
    expect(phonesIn(danger)[0]).toBe("191"); // the first button is the police
    expect(phonesIn(danger)).toContain("1300");
  });

  it.each(LOCALES)("says how to remove the chat where it was written (%s)", (locale) => {
    const [app, line] = [crisisReply("danger", locale), crisisReply("danger", locale, "line")];
    expect(app).not.toContain("LINE");
    expect(line).toContain("LINE");
    expect(line).not.toMatch(/[{}]|undefined/);
    expect(phonesIn(line)).toEqual(phonesIn(app));
  });

  it.each(LOCALES)("says in a letter that it is saved and that nobody was told, with the same numbers (%s)", (locale) => {
    for (const kind of ["self_harm", "danger"] as const) {
      const [chat, letter] = [crisisReply(kind, locale), crisisReply(kind, locale, "letter")];
      expect(letter).toMatch(locale === "th" ? /บันทึกจดหมายแล้ว และไม่ได้บอกใคร/ : /Your letter is saved, and nobody else has been told\./);
      expect(chat).not.toMatch(/letter|จดหมาย/i);
      expect(letter).not.toMatch(/[{}]|undefined|chat|แชท/i);
      expect(phonesIn(letter)).toEqual(phonesIn(chat));
    }
  });

  it("offers several numbers in both languages", () => {
    for (const locale of LOCALES) for (const kind of ["self_harm", "danger"] as const) expect(phonesIn(crisisReply(kind, locale)).length).toBeGreaterThan(4);
  });

  it("only turns known numbers into call buttons", () => {
    expect(phonesIn("Room 1234, 2026, 191, tel 0191919")).toEqual(["191"]);
  });
});
