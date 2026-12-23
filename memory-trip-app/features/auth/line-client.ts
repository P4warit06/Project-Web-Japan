// Signing in with LINE, the browser's part: get an ID token from LINE, hand it to our server, act on the
// answer. No React in here; components/auth/line-sign-in.tsx shows the steps.
import type { MessageKey } from "@/lib/i18n";
import type { LineLoginResponse } from "./types";

export type SignInStep =
  | { kind: "connecting" }
  /** LINE does not know this browser yet: it takes a tap. */
  | { kind: "button" }
  /** LINE knows the person, the book does not. */
  | { kind: "code"; idToken: string; codeLost: boolean }
  /** The code was right. The other person has not said yes yet. */
  | { kind: "asked" }
  | { kind: "failed"; error: MessageKey };

/** LINE was asked for a new token because the old one was refused: right away, or after a code was typed. */
export type AskedAgain = "token" | "code";

/** Longer than the server waits for LINE. */
const TIME_LIMIT_MS = 20_000;

const failed = (error: MessageKey): SignInStep => ({ kind: "failed", error });
/** The browser is on its way to another page. Never settles, so nothing changes on screen meanwhile. */
const leaving = () => new Promise<never>(() => {});

async function askServer(idToken: string, inviteCode?: string): Promise<LineLoginResponse> {
  try {
    const res = await fetch("/api/auth/line", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken, inviteCode }),
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    return (await res.json()) as LineLoginResponse;
  } catch {
    return { ok: false, error: "login.unreachable", status: 503 };
  }
}

async function goHome(): Promise<never> {
  const { forgetLine } = await import("@/lib/line/liff");
  forgetLine();
  location.replace("/"); // a full load, and Back does not lead to the login page
  return leaving();
}

async function askLineAgain(path: string): Promise<never> {
  const { goToLine } = await import("@/lib/line/liff");
  goToLine(path);
  return leaving();
}

/** `tapped`: the button was pressed, so going to LINE's page is what the person expects.
 *  `again`: LINE has just been asked for a new token. If that one is refused too, stop. */
export async function signIn(liffId: string, { tapped, again }: { tapped: boolean; again?: AskedAgain }): Promise<SignInStep> {
  let line: { loggedIn: boolean; idToken: string | null };
  try {
    const { connect } = await import("@/lib/line/liff");
    line = await connect(liffId);
  } catch {
    return failed("login.unreachable");
  }
  if (!line.loggedIn) return tapped ? askLineAgain("/login") : { kind: "button" };
  if (!line.idToken) return failed("login.notSetUp"); // the LIFF app lacks the scope "openid"

  const answer = await askServer(line.idToken);
  if (answer.ok) return goHome();
  if (answer.error === "login.notMember") return { kind: "code", idToken: line.idToken, codeLost: again === "code" };
  if (answer.error === "login.asked") return { kind: "asked" };
  if (answer.error === "login.expired" && !again) return askLineAgain("/login?again=1");
  return failed(answer.error);
}

/** Uses an invite code. Comes back with an error, or with "login.asked": now the other person decides. */
export async function join(idToken: string, inviteCode: string): Promise<MessageKey> {
  const answer = await askServer(idToken, inviteCode);
  if (answer.ok) return goHome();
  // The page was open for more than an hour. The code itself never goes into an address.
  if (answer.error === "login.expired") return askLineAgain("/login?again=code");
  return answer.error;
}
