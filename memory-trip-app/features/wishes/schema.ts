import { z } from "zod";
import { idField, newIdField, switchField, wasField } from "@/features/common/form";
import { bothOrNeither, placeFields } from "@/features/places/schema";

export const createWishSchema = placeFields.extend({ newId: newIdField }).superRefine(bothOrNeither);
export const updateWishSchema = placeFields.extend({ id: idField, was: wasField(placeFields) }).superRefine(bothOrNeither);
export const wishHeartSchema = z.object({ id: idField, on: switchField });
export const takeWishSchema = z.object({ id: idField, tripId: idField });
export const deleteSchema = z.object({ id: idField });
