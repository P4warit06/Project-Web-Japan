// Form handlers of the demo. Same contract as the real Server Actions (features/*/actions.ts)
// and the SAME validation (the real zod schemas), but they write to the browser store.
import { emptySchema, entrySchema } from "@/features/bin/schema";
import { BIN_PROBLEMS, type BinProblem, type BringBackState } from "@/features/bin/types";
import { withBinned } from "@/features/bin/urls";
import { createBookingSchema, idSchema as bookingIdSchema, updateBookingSchema } from "@/features/bookings/schema";
import { bookingHref, bookingsHref } from "@/features/bookings/urls";
import * as budgetForms from "@/features/budget/schema";
import { BUDGET_PROBLEMS, type BudgetProblem } from "@/features/budget/types";
import { idField, parseForm as parseServerForm, rawFormValues } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { deletePhotosSchema, intoMemorySchema, memoryWithSchema, parsePhotos, photoDaySchema, photoHeartsSchema } from "@/features/media/schema";
import type { TidyFormState } from "@/features/media/types";
import { createMemorySchema, deleteSchema as deleteMemorySchema, heartSchema, sideSchema, updateMemorySchema } from "@/features/memories/schema";
import * as packingForms from "@/features/packing/schema";
import { PACKING_PROBLEMS, STARTER_KEYS, type PackingProblem } from "@/features/packing/types";
import { createPlaceSchema, deleteSchema as deletePlaceSchema, updatePlaceSchema } from "@/features/places/schema";
import { createPlanItemSchema, deleteSchema as deletePlanItemSchema, updatePlanItemSchema } from "@/features/plan/schema";
import type { PlanFormState } from "@/features/plan/types";
import { createTripSchema, deleteSchema as deleteTripSchema, updateTripSchema } from "@/features/trips/schema";
import * as wishForms from "@/features/wishes/schema";
import type { WishProblem } from "@/features/wishes/types";
import { createT } from "@/lib/i18n";
import { z } from "zod";
import * as bin from "./bin";
import { chatStore } from "./chat-store";
import * as data from "./data";
import { navigate } from "./router";
import { demoStore, localeStore } from "./store";
import { demoText } from "./strings";

const stamp = () => ({ id: newId(), now: new Date().toISOString() });

export function newId(): string {
  return crypto.randomUUID();
}

/** An error is the key of a text, and a text that is no key is shown as it is. */
export const storageFull = () => demoText[localeStore.get()].storageFull;
const full = (): FormState => ({ ok: false, formError: storageFull() });
const NOT_FOUND: FormState = { ok: false, formError: "errors.notFound" };

/** Saves without leaving the page. Null: there is nothing to change any more. */
function saveChange(next: data.DemoState | null): FormState {
  if (!next) return NOT_FOUND;
  return demoStore.commit(next) ? { ok: true } : full();
}

/** The forms also send what a server needs when an answer gets lost or two people write at once. Here is neither. */
function parseForm<T extends object>(schema: z.ZodType<T>, formData: FormData, parse: typeof parsePhotos = parseServerForm) {
  const parsed = parse(schema, formData);
  if (!parsed.ok) return parsed;
  const data: T & { newId?: unknown; was?: unknown } = parsed.data;
  delete data.newId;
  delete data.was;
  return { ok: true as const, data: data as Omit<T, "newId" | "was"> };
}

/** Saves `next` and goes to `to`. Returns an error state if it could not be saved. */
function finish(next: data.DemoState | null, to: string): FormState {
  if (!next) return NOT_FOUND;
  if (!demoStore.commit(next)) return full();
  navigate(to);
  return { ok: true };
}

/** Deletes something. In a browser without room for the bin that must work as well: then there is less in the bin, or
 *  nothing. Returns whether it can come back. */
function commitDeletion(next: data.DemoState): boolean {
  const ways = [next, { ...next, bin: next.bin.slice(0, 1) }, { ...next, bin: [] }];
  return Boolean(ways.find((way) => demoStore.commit(way))?.bin.length);
}

/** Deletes something and goes to `to`, where the way back is offered. */
function finishDeletion(next: data.DemoState | null, { id }: data.Stamp, to: string): void {
  navigate(withBinned(to, next && commitDeletion(next) ? id : null));
}

export async function createTripAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(createTripSchema, formData);
  if (!parsed.ok) return parsed.state;
  const s = stamp();
  return finish(data.createTrip(demoStore.get(), parsed.data, s), `/trips/${s.id}`);
}

export async function updateTripAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(updateTripSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  return finish(data.updateTrip(demoStore.get(), id, input), `/trips/${id}`);
}

export async function deleteTripAction(formData: FormData): Promise<void> {
  const parsed = parseForm(deleteTripSchema, formData);
  const s = stamp();
  finishDeletion(parsed.ok ? bin.deleteTrip(demoStore.get(), parsed.data.id, s) : null, s, "/trips");
}

export async function createPlaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(createPlaceSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, ...input } = parsed.data;
  return finish(data.createPlace(demoStore.get(), tripId, input, stamp()), `/trips/${tripId}`);
}

export async function updatePlaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(updatePlaceSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  const result = data.updatePlace(demoStore.get(), id, input);
  return finish(result?.state ?? null, `/trips/${result?.tripId ?? ""}`);
}

export async function deletePlaceAction(formData: FormData): Promise<void> {
  const parsed = parseForm(deletePlaceSchema, formData);
  if (!parsed.ok) return navigate("/trips");
  const { state, tripId } = data.deletePlace(demoStore.get(), parsed.data.id);
  demoStore.commit(state);
  navigate(tripId ? `/trips/${tripId}` : "/trips");
}

export async function createMemoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(createMemorySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, ...input } = parsed.data;
  return finish(data.createMemory(demoStore.get(), tripId, input, stamp()), `/trips/${tripId}`);
}

export async function updateMemoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(updateMemorySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  const result = data.updateMemory(demoStore.get(), id, input);
  return finish(result?.state ?? null, `/trips/${result?.tripId ?? ""}`);
}

export async function saveSideAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(sideSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, content } = parsed.data;
  return saveChange(data.changeSide(demoStore.get(), id, { content }));
}

export async function setHeartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(heartSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, on: heart } = parsed.data;
  return saveChange(data.changeSide(demoStore.get(), id, { heart }));
}

export async function deleteMemoryAction(formData: FormData): Promise<void> {
  const parsed = parseForm(deleteMemorySchema, formData);
  const s = stamp();
  const deleted = parsed.ok ? bin.deleteMemory(demoStore.get(), parsed.data.id, s) : null;
  finishDeletion(deleted?.state ?? null, s, deleted ? `/trips/${deleted.tripId}` : "/trips");
}

export async function createBookingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(createBookingSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, ...input } = parsed.data;
  const s = stamp();
  const next = data.createBooking(demoStore.get(), tripId, input, s);
  if (typeof next === "string") return { ok: false, formError: next, values: rawFormValues(formData) };
  return finish(next, bookingHref(tripId, s.id));
}

export async function updateBookingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(updateBookingSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  const result = data.updateBooking(demoStore.get(), id, input);
  return finish(result?.state ?? null, bookingHref(result?.tripId ?? "", id));
}

export async function deleteBookingAction(formData: FormData): Promise<void> {
  const parsed = parseForm(bookingIdSchema, formData);
  const s = stamp();
  const deleted = parsed.ok ? bin.deleteBooking(demoStore.get(), parsed.data.id, s) : null;
  finishDeletion(deleted?.state ?? null, s, deleted ? bookingsHref(deleted.tripId) : "/trips");
}

/** Saves the plan without leaving the page. `next` may also be the reason why a line can not be saved. */
function savePlan(next: data.DemoState | string, formData: FormData): FormState {
  if (typeof next === "string") return { ok: false, formError: next, values: rawFormValues(formData) };
  return demoStore.commit(next) ? { ok: true } : { ...full(), values: rawFormValues(formData) };
}

export async function createPlanItemAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const parsed = parseForm(createPlanItemSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, ...input } = parsed.data;
  const state = savePlan(data.createPlanItem(demoStore.get(), tripId, input, stamp()), formData);
  return state.ok ? { ok: true, saved: { title: input.title, day: input.day }, values: { day: input.day ?? "" } } : state;
}

export async function updatePlanItemAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const parsed = parseForm(updatePlanItemSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  const state = savePlan(data.updatePlanItem(demoStore.get(), id, input, stamp().now), formData);
  return state.ok ? { ok: true, saved: { title: input.title, day: input.day } } : state;
}

export async function deletePlanItemAction(_prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const parsed = parseForm(deletePlanItemSchema, formData);
  return parsed.ok ? savePlan(data.deletePlanItem(demoStore.get(), parsed.data.id), formData) : parsed.state;
}

// ---- the wish list ----

const WISHES = "/places/wishes";

/** Goes back to the list. `next` may also be the reason why it can not be saved. */
const finishWish = (next: data.DemoState | WishProblem): FormState =>
  typeof next === "string" ? { ok: false, formError: next } : finish(next, WISHES);
const saveWish = (next: data.DemoState | WishProblem): FormState =>
  typeof next === "string" ? { ok: false, formError: next } : saveChange(next);

export async function createWishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(wishForms.createWishSchema, formData);
  return parsed.ok ? finishWish(data.createWish(demoStore.get(), parsed.data, stamp())) : parsed.state;
}

export async function updateWishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(wishForms.updateWishSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  return finishWish(data.updateWish(demoStore.get(), id, input));
}

export async function setWishHeartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(wishForms.wishHeartSchema, formData);
  return parsed.ok ? saveWish(data.setWishHeart(demoStore.get(), parsed.data.id, parsed.data.on)) : parsed.state;
}

export async function takeWishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(wishForms.takeWishSchema, formData);
  return parsed.ok ? saveWish(data.takeWish(demoStore.get(), parsed.data.id, parsed.data.tripId, stamp().now)) : parsed.state;
}

export async function deleteWishAction(formData: FormData): Promise<void> {
  const parsed = parseForm(wishForms.deleteSchema, formData);
  if (parsed.ok) demoStore.commit(data.deleteWish(demoStore.get(), parsed.data.id));
  navigate(WISHES);
}

const returnTo = z.string().optional();
const mediaDeleteSchema = z.object({ id: idField, returnTo });
const coverSchema = z.object({ tripId: idField, mediaId: z.string().optional(), returnTo });

/** Only paths inside the demo are allowed as a return target. */
function safeTo(value: string | undefined, fallback: string): string {
  return value && /^\/[A-Za-z0-9/_?=&%.-]*$/.test(value) && !value.startsWith("//") ? value : fallback;
}

export async function deleteMediaAction(formData: FormData): Promise<void> {
  const parsed = parseForm(mediaDeleteSchema, formData);
  const s = stamp();
  finishDeletion(parsed.ok ? bin.deleteMedia(demoStore.get(), parsed.data.id, s) : null, s, safeTo(parsed.ok ? parsed.data.returnTo : undefined, "/gallery"));
}

export async function setTripCoverAction(formData: FormData): Promise<void> {
  const parsed = parseForm(coverSchema, formData);
  if (!parsed.ok) return navigate("/trips");
  const { tripId, mediaId, returnTo: back } = parsed.data;
  const next = data.setCover(demoStore.get(), tripId, mediaId ? mediaId : null);
  if (next) demoStore.commit(next);
  navigate(safeTo(back, `/trips/${tripId}`));
}

export async function setPhotoDayAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parsePhotos(photoDaySchema, formData);
  if (!parsed.ok) return parsed.state;
  return saveChange(data.setPhotoDay(demoStore.get(), parsed.data.photo, parsed.data.day));
}

export async function setPhotoHeartsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parsePhotos(photoHeartsSchema, formData);
  if (!parsed.ok) return parsed.state;
  return saveChange(data.setPhotoHearts(demoStore.get(), parsed.data.photo, parsed.data.on));
}

export async function putIntoMemoryAction(_prev: TidyFormState, formData: FormData): Promise<TidyFormState> {
  const parsed = parseForm(intoMemorySchema, formData, parsePhotos);
  if (!parsed.ok) return parsed.state;
  const { tripId, photo, into } = parsed.data;
  return saveChange(data.putIntoMemory(demoStore.get(), tripId, photo, into));
}

export async function writeMemoryWithAction(_prev: TidyFormState, formData: FormData): Promise<TidyFormState> {
  const parsed = parseForm(memoryWithSchema, formData, parsePhotos);
  if (!parsed.ok) return parsed.state;
  const { tripId, photo, ...input } = parsed.data;
  const s = stamp();
  const state = saveChange(data.writeMemoryWith(demoStore.get(), tripId, photo, input, s));
  return state.ok ? { ...state, memoryId: s.id } : state;
}

export async function deletePhotosAction(_prev: TidyFormState, formData: FormData): Promise<TidyFormState> {
  const parsed = parseForm(deletePhotosSchema, formData, parsePhotos);
  if (!parsed.ok) return parsed.state;
  const s = stamp();
  const next = bin.deletePhotos(demoStore.get(), parsed.data.tripId, parsed.data.photo, s);
  if (!next) return NOT_FOUND;
  return { ok: true, entryId: commitDeletion(next) ? s.id : undefined };
}

// ---- the bin ----

const binProblem = (problem: BinProblem) => ({ ok: false, formError: BIN_PROBLEMS[problem] });

export async function bringBackAction(_prev: BringBackState, formData: FormData): Promise<BringBackState> {
  const parsed = parseForm(entrySchema, formData);
  if (!parsed.ok) return parsed.state;
  const { now } = stamp();
  const back = bin.getBinEntry(demoStore.get(), parsed.data.id, now) ?? undefined;
  const next = bin.bringBack(demoStore.get(), parsed.data.id, now);
  const state = typeof next === "string" ? binProblem(next) : saveChange(next);
  return state.ok ? { ...state, back } : state;
}

export async function deleteForGoodAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(entrySchema, formData);
  if (!parsed.ok) return parsed.state;
  const next = bin.deleteForGood(demoStore.get(), parsed.data.id);
  return next ? saveChange(next) : binProblem("notFound");
}

export async function emptyBinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(emptySchema, formData);
  return parsed.ok ? saveChange(bin.emptyBin(demoStore.get(), parsed.data.until)) : parsed.state;
}

// ---- the packing list and the budget: they save and stay on the page ----

const saved = (next: data.DemoState): FormState => (demoStore.commit(next) ? { ok: true } : full());
const savePacking = (next: data.DemoState | PackingProblem): FormState =>
  typeof next === "string" ? { ok: false, formError: PACKING_PROBLEMS[next] } : saved(next);
const saveBudget = (next: data.DemoState | BudgetProblem): FormState =>
  typeof next === "string" ? { ok: false, formError: BUDGET_PROBLEMS[next] } : saved(next);

export async function addPackingItemsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(packingForms.addSchema, formData);
  return parsed.ok ? savePacking(data.addPackingItems(demoStore.get(), parsed.data, stamp())) : parsed.state;
}

export async function addStarterListAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(packingForms.starterSchema, formData);
  if (!parsed.ok) return parsed.state;
  const t = createT(localeStore.get());
  const names = STARTER_KEYS.map((key) => t(`packing.starter.${key}`));
  return savePacking(data.addStarterList(demoStore.get(), parsed.data.tripId, names, stamp()));
}

export async function setPackedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(packingForms.packedSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, packed } = parsed.data;
  return savePacking(data.updatePackingItem(demoStore.get(), id, { packed }));
}

export async function updatePackingItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(packingForms.updateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  return savePacking(data.updatePackingItem(demoStore.get(), id, input));
}

export async function deletePackingItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(packingForms.deleteSchema, formData);
  return parsed.ok ? savePacking(data.deletePackingItem(demoStore.get(), parsed.data.id)) : parsed.state;
}

export async function addBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(budgetForms.addSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, ...input } = parsed.data;
  return saveBudget(data.addBudgetItem(demoStore.get(), tripId, input, stamp()));
}

export async function updateBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(budgetForms.updateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { id, ...input } = parsed.data;
  return saveBudget(data.updateBudgetItem(demoStore.get(), id, input));
}

export async function deleteBudgetItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(budgetForms.deleteSchema, formData);
  return parsed.ok ? saveBudget(data.deleteBudgetItem(demoStore.get(), parsed.data.id)) : parsed.state;
}

export async function setRateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(budgetForms.rateSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, rate } = parsed.data;
  return saveBudget(data.setRate(demoStore.get(), tripId, rate));
}

export async function addPaybackAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(budgetForms.paybackSchema, formData);
  if (!parsed.ok) return parsed.state;
  const { tripId, fromId, currency, amount } = parsed.data;
  return saveBudget(data.addPayback(demoStore.get(), tripId, { fromId, currency, amount }, stamp()));
}

export async function deletePaybackAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(budgetForms.deleteSchema, formData);
  return parsed.ok ? saveBudget(data.deletePayback(demoStore.get(), parsed.data.id)) : parsed.state;
}

export async function clearChatAction(): Promise<void> {
  chatStore.set([]);
}

export async function resetDemoAction(): Promise<void> {
  demoStore.reset();
  chatStore.set([]);
  navigate("/");
}
