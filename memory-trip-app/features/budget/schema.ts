import { z } from "zod";
import { idField, requiredText } from "@/features/common/form";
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

export const addSchema = z.object({ tripId: idField, ...fields }).transform(readAmounts);
export const updateSchema = z.object({ id: idField, ...fields }).transform(readAmounts);
export const deleteSchema = z.object({ id: idField });

const MIN_RATE = 1; // 0.01 baht
const MAX_RATE = 100_000; // 1,000 baht

/** What 100 yen cost, typed in baht. Empty: no rate any more. */
export const rateSchema = z.object({
  tripId: idField,
  rate: amountText.transform((text, ctx) => {
    if (!text) return null;
    const parsed = parseAmount(text, "THB");
    if ("amount" in parsed && parsed.amount >= MIN_RATE && parsed.amount <= MAX_RATE) return parsed.amount;
    const tooFarOff = "amount" in parsed || parsed.error === "errors.amountTooLarge";
    ctx.addIssue({ code: "custom", message: tooFarOff ? "errors.rateRange" : parsed.error });
    return null;
  }),
});
