import "server-only";
// Data Access Layer for identity. EVERY page, Server Action and Route Handler that touches
// private data must call requireMember(); proxy.ts is only an optimistic redirect.
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { isDevLoginAllowed } from "./dev-login";
import { memberBySession, peopleOf, type CurrentUser } from "./members";
import { readSession } from "./session";
import type { Person } from "./types";

export type { CurrentUser } from "./members";

/** Current logged-in user, or null. Memoized per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  return session && memberBySession(db, session);
});

/** Use at the top of every private page/action. Redirects to /login when not signed in. */
export async function requireMember(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** The other one in the book, or null as long as there is nobody. */
export async function getPartner(): Promise<Person | null> {
  const { id: userId, coupleSpaceId } = await requireMember();
  return (await peopleOf(db, coupleSpaceId)).find(({ id }) => id !== userId) ?? null;
}

/** Dev-only: users the login page may offer. [] unless the mock login is allowed (see dev-login.ts). */
export async function listDevUsers(): Promise<{ id: string; displayName: string }[]> {
  if (!isDevLoginAllowed()) return [];
  const members = await db.coupleMember.findMany({
    select: { user: { select: { id: true, displayName: true } } },
    orderBy: { user: { displayName: "asc" } },
  });
  return members.map((m) => m.user);
}
