"use client";

import { useEffect } from "react";
import { guardCopy } from "@/features/offline/copy";

/** Wipes the trip saved on this phone if it belongs to somebody else or is too old. `me` null: signed out,
 *  so nothing may stay. Shows nothing. */
export function GuardCopy({ me }: { me: string | null }) {
  useEffect(() => void guardCopy(me), [me]);
  return null;
}
