import { z } from "zod";
import { idField, newIdField, optionalId, requiredText, wasField } from "@/features/common/form";
import { parseAmount } from "./money";
import { BUDGET_CATEGORIES, CURRENCIES, MAX_BUDGET_NAME, type Currency } from "./types";

/** Longer than any amount; it only keeps nonsense short. */
const amountText = z.string().trim().max(40).optional();

function readAmount(text: string | undefined, currency: Currency, path: string, ctx: z.RefinementCtx): number | null {
  if (!text) return null;
  const parsed = parseAmount(text, currency);
  if ("amount" in parsed) return parsed.amount;
  ctx.addIssue({ code: "custom", path: [path], message: parsed.error });
  return null;
}

const fields = {
  name: requiredText(MAX_BUDGET_NAME),
  category: z.enum(BUDGET_CATEGORIES),
  currency: z.enum(CURRENCIES),
  planned: amountText,
  spent: amountText,
  paidById: optionalId,
  paidForId: optionalId,
};
type Typed = { currency: Currency; planned?: string; spent?: string };

/** Which text is allowed depends on the currency, so the amounts are read when all fields are there. */
function readAmounts<T extends Typed>(typed: T, ctx: z.RefinementCtx) {
  if (!typed.planned && !typed.spent) ctx.addIssue({ code: "custom", path: ["planned"], message: "errors.amountMissing" });
  return {
    ...typed,
    planned: readAmount(typed.planned, typed.currency, "planned", ctx),
    spent: readAmount(typed.spent, typed.currency, "spent", ctx),
  };
}

export const addSchema = z.object({ tripId: idField, newId: newIdField, ...fields }).transform(readAmounts);
export const updateSchema = z
  .object({ id: idField, was: wasField(z.object(fields).transform(readAmounts)), ...fields })
  .transform(readAmounts);
export const deleteSchema = z.object({ id: idField });

/** `last`: see `addPaybackFor`. */
export const paybackSchema = z
  .object({ tripId: idField, newId: newIdField, last: optionalId, fromId: idField, currency: z.enum(CURRENCIES), amount: requiredText(40) })
  .transform((typed, ctx) => {
    const amount = readAmount(typed.amount, typed.currency, "amount", ctx);
    if (amount === 0) ctx.addIssue({ code: "custom", path: ["amount"], message: "errors.required" });
    return { ...typed, amount: amount ?? 0 };
  });

const MIN_RATE = 100; // 1 baht
const MAX_RATE = 100_000; // 1,000 baht

/** Nothing but zeros before the point: that is what one yen costs, or a mistake. */
const isBelowOne = (text: string) => /^[^1-9๑-๙]*\./.test(text.normalize("NFKC"));

/** What 100 yen cost, typed in baht. Empty: no rate any more. */
export const rateSchema = z.object({
  tripId: idField,
  rate: amountText.transform((text, ctx) => {
    if (!text) return null;
    const parsed = parseAmount(text, "THB");
    if ("amount" in parsed && parsed.amount >= MIN_RATE && parsed.amount <= MAX_RATE) return parsed.amount;
    const tooFarOff = "amount" in parsed || parsed.error === "errors.amountTooLarge" || isBelowOne(text);
    ctx.addIssue({ code: "custom", message: tooFarOff ? "errors.rateRange" : parsed.error });
    return null;
  }),
});
