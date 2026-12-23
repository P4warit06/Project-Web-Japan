"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { idField, parseForm } from "@/features/common/form";
import type { FormState } from "@/features/common/types";
import { isDevLoginAllowed } from "./dev-login";
import { getCurrentUser } from "./dal";
import { createSession, deleteSession, endSessions } from "./session";

const loginSchema = z.object({ userId: idField });

/** Form field: `userId`. Dev-only; always rejected in production (see dev-login.ts). Redirects to "/" on success. */
export async function devLoginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  // Mock login must never exist in production (real login = LINE, http.ts).
  if (!isDevLoginAllowed()) {
    return { ok: false, formError: "errors.invalid" };
  }
  const parsed = parseForm(loginSchema, formData);
  if (!parsed.ok) return parsed.state;

  const member = await db.coupleMember.findFirst({
    where: { userId: parsed.data.userId },
    select: { userId: true },
  });
  if (!member) return { ok: false, formError: "errors.notFound" };

  await createSession(member.userId);
  redirect("/");
}

/** <form action={logoutAction}>. Ends the session here and on every other device. "out" keeps the login page from signing in again by itself. */
export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser(); // null: this session had ended already, so it may not end others
  if (user) await endSessions(user.id);
  await deleteSession();
  redirect("/login?out=1");
}
