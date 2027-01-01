import type { MessageKey } from "@/lib/i18n";

/** Answer of POST /api/auth/line. `error` is an i18n key; the login page also decides by it what to show. */
export type LineLoginResponse = { ok: true } | { ok: false; error: MessageKey; status: number };

/** Somebody of the book, as the partner and the pages see them. */
export type Person = { id: string; name: string };
