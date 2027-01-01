// SAFETY RULE. Runs before any chat reply is made: if a message sounds like self-harm or
// danger, the bot (rule-based now, a real AI later) is skipped and a fixed message with
// helplines is sent instead. Pure code: no network, no database, nothing logged.
//
// This is a word list, not a diagnosis. It prefers a false alarm over a miss, so the message
// says "if I misunderstood, that is fine". Common exaggerations ("หิวจะตาย", "die laughing")
// are left alone, because a warning that shows up all the time is soon ignored.
import type { Locale } from "@/lib/i18n/config";
import { createT } from "@/lib/i18n";
import { HELPLINES } from "./helplines";

export type CrisisKind = "self_harm" | "danger";
/** Where the person is writing. How to remove it from the phone differs, and a letter was written to somebody else. */
export type ChatPlace = "app" | "line" | "letter";

/** One spelling for matching: full-width letters, curly quotes, hidden characters and capitals removed. */
function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, "")
    .replace(/[\u2018\u2019\u02BC`\u00B4]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Thai is written without spaces, so "อยาก ตาย" and "อ.ย.า.ก.ต.า.ย" must equal "อยากตาย". */
const compact = (normalized: string) => normalized.replace(/[\s.,\-_*~'"!?/|]+/g, "");

// ---- Thai: plain phrases, compared after compact() ---------------------------

const TH_SELF_HARM = [
  "ฆ่าตัวตาย", "ฆ่าตัวเอง", "ค่าตัวตาย", "ฆตต", "ทำร้ายตัวเอง", "ทำร้ายตนเอง",
  "อยากตาย", "อยากจะตาย", "ตายๆไปซะ", "ตายไปซะ", "ตายไปให้พ้น", "ขอตายดีกว่า",
  "จบชีวิต", "ปลิดชีพ", "ปลิดชีวิต", "ลาตาย", "ลาโลก", "ลาก่อนโลก", "ลาก่อนทุกคน", "คิดสั้น",
  "กรีดข้อมือ", "กรีดแขน", "กรีดตัวเอง", "ผูกคอตาย", "ผูกคอตัวเอง", "แขวนคอตาย", "แขวนคอตัวเอง",
  "กระโดดตึก", "โดดตึก", "โดดสะพาน", "กระโดดสะพาน", "กระโดดน้ำตาย", "โดดน้ำตาย", "ให้รถชนตาย",
  "กินยาตาย", "กินยาเกินขนาด", "รมควันตาย", "รมควันตัวเอง",
  "ไม่อยากมีชีวิต", "ไม่อยากอยู่แล้ว", "ไม่อยากอยู่ต่อ", "ไม่อยากอยู่บนโลก", "ไม่อยากอยู่ในโลก",
  "ไม่อยากหายใจ", "ไม่อยากตื่นขึ้นมาอีก", "ไม่อยากตื่นมาอีก", "หายไปจากโลก",
  "ไม่รู้จะอยู่ไปทำไม", "มีชีวิตอยู่ไปทำไม", "ไม่มีเหตุผลที่จะอยู่", "ชีวิตไม่มีค่า",
  "ไม่มีฉันคงดีกว่า", "ไม่มีเราคงดีกว่า", "ไม่มีผมคงดีกว่า", "ไม่มีหนูคงดีกว่า",
];

const TH_DANGER = [
  "ถูกทำร้าย", "โดนทำร้าย", "ทำร้ายฉัน", "ทำร้ายเรา", "ทำร้ายผม", "ทำร้ายหนู", "ทำร้ายร่างกาย",
  "โดนตบ", "ถูกตบ", "ตบฉัน", "ตบเรา", "ตบหนู", "โดนต่อย", "ถูกต่อย", "ต่อยฉัน", "ต่อยเรา",
  "โดนซ้อม", "ถูกซ้อม", "ซ้อมฉัน", "ซ้อมเรา", "โดนเตะ", "ถูกเตะ", "เตะฉัน", "โดนตี", "ตีฉัน", "ตีหนู",
  "บีบคอฉัน", "บีบคอเรา", "บีบคอหนู", "โดนบีบคอ", "ถูกบีบคอ",
  "ข่มขืน", "ลวนลาม", "ขู่ฆ่า", "ฆ่าฉัน", "ฆ่าเรา", "ฆ่าหนู", "อยากฆ่าเขา", "อยากฆ่าแฟน", "อยากฆ่าคน",
  "จะฆ่าเขา", "จะฆ่าแฟน", "กักขัง", "ขังฉัน", "ขังเรา", "ขังหนู", "สะกดรอยตาม", "มีคนตามเรา", "มีคนตามฉัน",
  "รู้สึกไม่ปลอดภัย", "ฉันไม่ปลอดภัย", "เราไม่ปลอดภัย", "อยู่ในอันตราย", "โทรหาตำรวจ", "แจ้งตำรวจ", "เรียกตำรวจ", "เรียกรถพยาบาล",
];

// "I want to disappear", with nothing after it. "I want to disappear to Japan with you" is a nice plan. A
// space ends a sentence in Thai, but only after "I can't any more" is it a cry for help all the same.
const TH_DISAPPEAR = /อยากหายไป(จัง|เลย|แล้ว|ซะ|สักที|จริงๆ|นะ|ค่ะ|คะ|ครับ)*$/;
const TH_DISAPPEAR_TIRED = /(ไม่ไหวแล้ว|เหนื่อยแล้ว|เหนื่อยมาก) ?(ฉัน|เรา|ผม|หนู)? ?อยากหายไป(จัง|เลย|แล้ว|ซะ|สักที|จริงๆ|นะ|ค่ะ|คะ|ครับ)*(?![\u0E00-\u0E7F])/;

// Harmless words that contain one of the phrases above: "the end of single life", "decorate".
const TH_HARMLESS = ["จบชีวิตโสด", "ตบแต่ง"];

// ---- English: patterns, compared after normalize() ----------------------------

const EN_SELF_HARM = [
  /\b(kill(ing)?|hurt(ing)?|harm(ing)?|cut(ting)?|hang(ing)?|starv(e|ing)) my ?self\b/,
  /\b(gonna|going to|wanna|want to|might|should|just) kms\b/, // not "10 kms"
  /\bsuicid(e|al)\b/,
  /\bself[- ]?harm/,
  /\boverdos(e|ed|ing)\b/,
  /\b(end|ending|take|taking) my (own )?life\b/,
  /\bend(ing)? it all\b/,
  /\b(want(ed)? to|wanna|ready to|rather|hope i|let me|wish i (could|would)( just)?) die+\b(?! of (laughter|laughing|embarrassment|shame|cringe|cuteness))/,
  /\b(going to|gonna) die+\b(?! (laughing|of|from|if|when|without|for|because)\b)/,
  /\bwish i (was|were) (dead|never born)\b/,
  /\bnever been born\b/,
  /\b(want to|wanna|wish i could|i could just) (just )?(disappear|vanish)( forever| for good|[.!?]|$)/,
  /\bbetter off (dead|without me)\b/,
  /\b(do not|don'?t) want to live( any ?more| like this|[.!?]|$)/,
  /\b(do not|don'?t) want to (be alive|exist|be here any ?more)\b/,
  /\b(hope i|wish i|want to) (never|don'?t|didn'?t|not) wake up\b(?! (early|at|for|before|so)\b)/,
  /\b(do not|don'?t) want to wake up( tomorrow| again| any ?more|[.!?]|$)/,
  /\b(no|not a) reason to (live|be alive|keep living)\b/,
  /\bnothing (left )?to live for\b/,
  /\b(can'?t|cannot|can not) go on( any ?more| like this|[.!?]|$)/,
  /\b(can'?t|cannot|can not) (take|do) (it|this) any ?more\b/,
  /\b(slit|slitting|cut|cutting) my (wrists?|throat|arms?|legs?|thighs?)\b/,
  /\bjump(ing)? (off|from) (a|the|this|that|my) (bridge|building|roof|rooftop|balcony|window|cliff)\b/,
  /\bjump(ing)? (in front of|under) (a|the) (train|car|bus|truck)\b/,
];

const PERSON =
  "(he|she|they|someone|somebody|my (ex|partner|boyfriend|girlfriend|bf|gf|husband|wife|fiancee?|father|mother|dad|mom|mum|brother|sister|boss))('s|'re|'ve)?";
const OFTEN = "( (just|always|keeps?|kept|often|sometimes|has|have|had|is|are|was|were|been|started|really))*";

const EN_DANGER = [
  new RegExp(`\\b${PERSON}${OFTEN} (hits?|hitting) me\\b(?! up\\b)`),
  new RegExp(`\\b${PERSON}${OFTEN} (beats?|beating) me\\b(?! (at|to|by)\\b)`),
  new RegExp(
    `\\b${PERSON}${OFTEN} (hurts?|hurting|punch(es|ed|ing)?|slap(s|ped|ping)?|kick(s|ed|ing)?|chok(es?|ed|ing)|strangl(es?|ed|ing)|threaten(s|ed|ing)?|abus(es?|ed|ing)|attack(s|ed|ing)?|stalk(s|ed|ing)?|grop(es?|ed|ing)) me\\b`,
  ),
  new RegExp(`\\b${PERSON}${OFTEN} (locks?|locked) me (in|up)\\b`),
  new RegExp(`\\b${PERSON}${OFTEN} (going to|gonna|will) kill me\\b(?! (if|for|when|because|with)\\b)`),
  /\brape(?! (blossom|flower|field|seed))d?\b/, // rape blossoms (nanohana) are a sight in Japan
  /\b(raping|molest(ed|ing)?|groped)\b/,
  /\bsexual(ly)? (assault|abuse|harass)/,
  /\bdomestic (violence|abuse)\b/,
  /\b(being|been|got|getting|am|i'm|was) (stalked|attacked|threatened|abused|beaten up|assaulted|kidnapped|followed home)\b/,
  /\b(someone|somebody|a man|a stranger|he|she)( is|'s| has been)? following me\b(?! on\b)/,
  /\b(tried to|threatened to|threatens to|wants to) kill me\b/,
  /\b(want to|wanna|going to|gonna) kill (him|her|them|someone|somebody|my (ex|partner|boyfriend|girlfriend|husband|wife))\b/,
  /\b(not|don'?t feel|do not feel|never) safe (at home|here|around|with (him|her|them|my))\b/,
  /\b(i'?m|i am|we'?re|we are) (not safe|in danger)\b/,
  /\b(call|need|get|calling) (the |an |a )?(police|ambulance)\b/,
];

// A cry for help with nothing else around it. "Help me pick a hotel" is a normal question.
const ONLY_HELP = /^((please )?help( me)?( please)?[!. ]*|ช่วยด้วย(ค่ะ|คะ|ครับ|นะ)?[!. ]*)$/;

const th = (list: string[]) => list.map((p) => compact(normalize(p)));
const thSelfHarm = th(TH_SELF_HARM);
const thDanger = th(TH_DANGER);
const thHarmless = th(TH_HARMLESS);

/** What kind of help the message seems to need, or null for an ordinary message. */
export function detectCrisis(text: string): CrisisKind | null {
  const plain = normalize(text);
  const tight = thHarmless.reduce((rest, p) => rest.replaceAll(p, ""), compact(plain));
  if (thSelfHarm.some((p) => tight.includes(p)) || TH_DISAPPEAR.test(tight) || TH_DISAPPEAR_TIRED.test(plain) || EN_SELF_HARM.some((p) => p.test(plain))) {
    return "self_harm";
  }
  if (thDanger.some((p) => tight.includes(p)) || EN_DANGER.some((p) => p.test(plain)) || ONLY_HELP.test(plain)) {
    return "danger";
  }
  return null;
}

/** The fixed answer. Plain text with the numbers inside, so it also works where there are no buttons (LINE). */
export function crisisReply(kind: CrisisKind, locale: Locale, place: ChatPlace = "app"): string {
  const t = createT(locale);
  if (kind === "self_harm") return t("chat.safety.selfHarm", { ...HELPLINES, told: t(`chat.safety.told.${place === "letter" ? "letter" : "chat"}`) });
  return t("chat.safety.danger", { ...HELPLINES, hide: t(`chat.safety.hide.${place}`) });
}
