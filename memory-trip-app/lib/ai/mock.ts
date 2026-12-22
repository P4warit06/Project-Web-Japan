// The rule-based bot: looks for a few words and answers from a fixed list, in Thai or English.
// Needs no key, no network, and always gives the same answer to the same conversation.
// It never plays a person: it says it is a program and points back to the partner or the book.
import type { Locale } from "@/lib/i18n/config";
import { languageOf } from "./language";
import type { ChatContext, ChatProvider, ChatTurn } from "./provider";

type Rule = { when: RegExp; say: Record<Locale, readonly string[]> };

// Checked from top to bottom; the first match wins.
const RULES: readonly Rule[] = [
  {
    // who or what are you
    when: /\b(who|what) are you\b|\bare you (a |an |the )?(real|human|person|bot|robot|ai|program|my)\b|คุณเป็นใคร|เธอเป็นใคร|นายเป็นใคร|เป็นคนจริง|เป็นบอท|เป็นเอไอ|เป็น ?ai|เป็นคนหรือ/i,
    say: {
      en: ["I'm a small program inside your trip book. I'm not a person and not your partner, and I only know a few fixed answers."],
      th: ["ฉันเป็นโปรแกรมเล็กๆ ในสมุดทริปเล่มนี้ ไม่ใช่คน ไม่ใช่แฟนของคุณ และตอบได้แค่คำตอบที่เตรียมไว้"],
    },
  },
  {
    // asked to act as a partner
    when: /\b(i love you|love you|do you love me|be my (boyfriend|girlfriend|partner|husband|wife)|pretend (to be|you are|you're))\b|รักเธอ|รักนะ|รักคุณ|รักฉันไหม|รักเราไหม|เป็นแฟนกัน|เป็นแฟนเรา|เป็นแฟนฉัน|แกล้งเป็นแฟน|ทำตัวเป็นแฟน/i,
    say: {
      en: ["That one belongs to your partner, not to a program. You could write it as a memory and let them find it."],
      th: ["คำนี้เก็บไว้บอกแฟนดีกว่า ฉันเป็นแค่โปรแกรม ลองเขียนเป็นความทรงจำไว้ให้เขามาเจอก็ได้นะ"],
    },
  },
  {
    when: /\bwhat can (you|i) do\b|\bwhat do you do\b|\bhow (do|does) (i|this|it)\b.*\b(work|use)\b|ทำอะไรได้|ช่วยอะไรได้|ใช้ยังไง|ใช้งานยังไง|ใช้อย่างไร/i,
    say: {
      en: ["I can listen, and give you a small push to write things down. Tell me about a trip, a meal, or how today felt. I can't look at your trips or photos."],
      th: ["ฉันรับฟังได้ และช่วยสะกิดให้คุณจดเรื่องไว้ เล่าเรื่องทริป มื้ออร่อย หรือวันนี้เป็นยังไงก็ได้ แต่ฉันเปิดดูทริปหรือรูปของคุณไม่ได้"],
    },
  },
  {
    when: /\b(thanks|thank you|thx)\b|ขอบคุณ|ขอบใจ/i,
    say: { en: ["You're welcome."], th: ["ยินดีเลย"] },
  },
  {
    // an argument
    when: /\b(argu(e|ed|ing|ment)|fought|had a fight|fighting|mad at|angry)\b|ทะเลาะ|โกรธ|งอน/i,
    say: {
      en: [
        "That sounds hard. It can help to wait until you're both calm, then say how you felt rather than who was wrong.",
        "Trips are tiring, and tired people argue. Would you like to write down what you wish you had said?",
      ],
      th: [
        "ฟังดูหนักเลยนะ รอให้ใจเย็นลงทั้งคู่ แล้วค่อยบอกว่ารู้สึกยังไง ดีกว่าบอกว่าใครผิด",
        "เที่ยวกันมันเหนื่อย พอเหนื่อยก็ทะเลาะกันง่าย ลองเขียนสิ่งที่อยากพูดไว้ก่อนไหม",
      ],
    },
  },
  {
    when: /\b(sad|cry|crying|cried|lonely|heartbroken|upset|depressed|stressed|anxious)\b|เศร้า|ร้องไห้|เหงา|เสียใจ|ท้อ|เครียด|กังวล/i,
    say: {
      en: [
        "I'm sorry it feels like that today. Do you want to tell me what happened? Someone close to you would want to hear it too.",
        "That's a lot to carry. I can listen, but a friend or your partner can do much more than I can.",
      ],
      th: [
        "เสียใจด้วยนะที่วันนี้รู้สึกแบบนั้น อยากเล่าไหมว่าเกิดอะไรขึ้น คนใกล้ตัวคุณก็คงอยากฟังเหมือนกัน",
        "ฟังแล้วหนักใจแทน ฉันรับฟังได้ แต่เพื่อนหรือแฟนช่วยคุณได้มากกว่าฉันเยอะ",
      ],
    },
  },
  {
    when: /\bmiss(ing)? (him|her|you|them|my|us|that|the)\b|คิดถึง/i,
    say: {
      en: ["Missing someone is a good reason to send them one photo from your last trip."],
      th: ["คิดถึงก็ส่งรูปจากทริปล่าสุดไปให้เขาสักรูปสิ"],
    },
  },
  {
    when: /\b(tired|exhausted|sleepy|worn out)\b|เหนื่อย|ง่วง|เพลีย|หมดแรง/i,
    say: {
      en: ["Sounds like a long day. Drink some water and rest. The story can wait until tomorrow."],
      th: ["วันนี้คงยาวน่าดู ดื่มน้ำ พักก่อนนะ เรื่องราวค่อยจดพรุ่งนี้ก็ได้"],
    },
  },
  {
    when: /\b(food|eat|ate|eating|hungry|lunch|dinner|breakfast|ramen|sushi|coffee|restaurant)\b|หิว|กิน|อาหาร|อร่อย|ราเมง|ราเม็ง|ซูชิ|กาแฟ|ร้าน/i,
    say: {
      en: [
        "What did it taste like? One line about a meal brings back the whole evening later.",
        "Good choice of topic. Add the restaurant as a place in your trip, so you can find it again.",
      ],
      th: [
        "รสชาติเป็นยังไงบ้าง จดเรื่องมื้อนั้นไว้สักบรรทัด วันหลังจะนึกออกทั้งคืนเลย",
        "เรื่องกินนี่สำคัญ เพิ่มร้านนั้นเป็นสถานที่ในทริปไว้ คราวหน้าจะได้กลับไปถูก",
      ],
    },
  },
  {
    when: /\b(photos?|pictures?|camera|selfie)\b|รูป|ภาพถ่าย|ถ่ายภาพ|กล้อง/i,
    say: {
      en: ["Pick the one photo that is a bit blurry but makes you laugh. You can add photos on the page of a trip or a memory."],
      th: ["ลองเลือกรูปที่เบลอนิดๆ แต่เห็นแล้วขำ เพิ่มรูปได้ในหน้าทริปหรือหน้าความทรงจำ"],
    },
  },
  {
    when: /\b(trip|trips|travel(l?ing|led)?|flight|hotel|vacation|holiday|japan|tokyo|kyoto|osaka|hokkaido)\b|ทริป|เที่ยว|เดินทาง|ญี่ปุ่น|โตเกียว|เกียวโต|โอซาก้า|ฮอกไกโด|โรงแรม|เครื่องบิน/i,
    say: {
      en: [
        "What is the first thing you remember from it? Start the memory with that.",
        "Tell me one small thing nobody took a photo of.",
      ],
      th: [
        "นึกถึงทริปนั้นแล้วนึกถึงอะไรก่อน เริ่มเขียนจากตรงนั้นเลย",
        "เล่าเรื่องเล็กๆ ที่ไม่มีใครถ่ายรูปไว้ให้ฟังหน่อย",
      ],
    },
  },
  {
    when: /\b(happy|great|wonderful|amazing|awesome|fun|excited|glad)\b|มีความสุข|ดีใจ|สนุก|ตื่นเต้น|ฟิน/i,
    say: {
      en: ["That's good to hear. What made it good? Write it down before it fades."],
      th: ["ดีจัง อะไรทำให้รู้สึกดีขนาดนั้น จดไว้ก่อนจะลืมนะ"],
    },
  },
  {
    when: /\b(bye|goodbye|good night|see you)\b|ฝันดี|บ๊ายบาย|บายๆ|ไปก่อนนะ/i,
    say: { en: ["See you. Good night if it's late."], th: ["แล้วเจอกัน ถ้าดึกแล้วก็ฝันดีนะ"] },
  },
  {
    when: /^\s*(hi|hello|hey|good (morning|afternoon|evening))\b|สวัสดี|หวัดดี|ดีจ้า|ฮัลโหล/i,
    say: { en: ["Hello, {name}. How was today?"], th: ["สวัสดี {name} วันนี้เป็นยังไงบ้าง"] },
  },
];

const DEFAULT: Record<Locale, readonly string[]> = {
  en: [
    "I only know a few fixed answers, so I may have missed that. Tell me a little more?",
    "Go on, I'm listening.",
    "That could be a line in your book. When did it happen?",
  ],
  th: [
    "ฉันตอบได้แค่ไม่กี่เรื่อง เลยอาจตามไม่ทัน เล่าเพิ่มอีกหน่อยได้ไหม",
    "เล่าต่อได้เลย ฟังอยู่",
    "เรื่องนี้จดลงสมุดได้เลยนะ เกิดขึ้นเมื่อไหร่",
  ],
};

// Right after a safety message, jokes and small talk would be wrong.
const AFTER_SAFETY: Record<Locale, readonly string[]> = {
  en: [
    "I'm still here. Have you been able to reach someone, or call one of the numbers above? A real person can help more than I can.",
    "I'm listening. If it gets heavy again, the numbers above answer day and night.",
  ],
  th: [
    "ฉันยังอยู่ตรงนี้นะ ได้คุยกับใครหรือโทรเบอร์ด้านบนแล้วหรือยัง คนจริงๆ ช่วยคุณได้มากกว่าฉัน",
    "ฟังอยู่นะ ถ้าใจหนักขึ้นมาอีก เบอร์ด้านบนโทรได้ทั้งวันทั้งคืน",
  ],
};

export class MockProvider implements ChatProvider {
  async reply(messages: readonly ChatTurn[], ctx: ChatContext): Promise<string> {
    const last = messages.at(-1)?.content ?? "";
    const lang = languageOf(last, ctx.locale);
    // Each later exchange adds two messages: 0 = right after the safety message, 1 = one after that.
    const since = Math.floor((messages.length - 2 - messages.findLastIndex((m) => m.role === "system")) / 2);
    if (messages.some((m) => m.role === "system") && since < AFTER_SAFETY[lang].length) return AFTER_SAFETY[lang][since];

    const options = (RULES.find((r) => r.when.test(last))?.say ?? DEFAULT)[lang];
    // Take turns through the answers, so asking twice does not repeat the same line.
    const turn = messages.filter((m) => m.role === "user").length - 1;
    return options[Math.max(0, turn) % options.length].replace("{name}", ctx.displayName);
  }
}
