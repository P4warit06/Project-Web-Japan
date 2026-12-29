// From what people type to whole yen and satang, and back. The digits go straight into a whole number and never
// through a fraction such as 0.1, which a computer cannot store exactly.
import type { Currency } from "./types";

/** In whole yen or whole baht. */
export const MAX_AMOUNT = 9_999_999;

export type ParsedAmount = { amount: number } | { error: string };

const SIGNS: Record<Currency, string> = { JPY: "¥", THB: "฿" };
const THAI_ZERO = "๐".charCodeAt(0);
// Commas only where thousands end: "12,50" could mean 12.50 or 1,250, so it is asked again.
const NUMBER = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/;

/** "12,500" -> 12500 yen; "฿350.5" or "๓๕๐.๕" -> 35050 satang. Errors are i18n keys. */
export function parseAmount(text: string, currency: Currency): ParsedAmount {
  const plain = text
    .normalize("NFKC") // the wide ￥１２０ of a Japanese keyboard
    .replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - THAI_ZERO))
    .trim();
  const match = NUMBER.exec(withoutSign(plain, SIGNS[currency]).trim());
  if (!match) return { error: "errors.amount" };
  const [, whole, decimals = ""] = match;
  if (currency === "JPY" && decimals) return { error: "errors.amountYen" };
  if (decimals.length > 2) return { error: "errors.amountSatang" };

  const units = Number(whole.replaceAll(",", ""));
  const amount = currency === "JPY" ? units : units * 100 + Number(decimals.padEnd(2, "0"));
  const max = currency === "JPY" ? MAX_AMOUNT : MAX_AMOUNT * 100;
  return amount > max ? { error: "errors.amountTooLarge" } : { amount };
}

/** The sign may stand before or after the number. The sign of the other currency stays, and is then refused. */
function withoutSign(text: string, sign: string): string {
  if (text.startsWith(sign)) return text.slice(1);
  return text.endsWith(sign) ? text.slice(0, -1) : text;
}

/** For a text field: 12500 yen -> "12500", 35050 satang -> "350.50". */
export function amountToText(amount: number | null, currency: Currency): string {
  if (amount === null) return "";
  if (currency === "JPY") return String(amount);
  const satang = amount % 100;
  const baht = String((amount - satang) / 100);
  return satang === 0 ? baht : `${baht}.${String(satang).padStart(2, "0")}`;
}
