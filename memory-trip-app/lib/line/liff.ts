// The only file that touches LINE's browser SDK (LIFF). Load it with import(), so that no page but
// /login ever downloads it. Only the parts we need are included.
// https://developers.line.biz/en/docs/liff/pluggable-sdk/
import { liff } from "@line/liff/core";
import GetIDToken from "@line/liff/get-id-token";
import IsInClient from "@line/liff/is-in-client";
import IsLoggedIn from "@line/liff/is-logged-in";
import Login from "@line/liff/login";
import Logout from "@line/liff/logout";

for (const part of [new GetIDToken(), new IsInClient(), new IsLoggedIn(), new Login(), new Logout()]) liff.use(part);

const TIME_LIMIT_MS = 15_000;

/** Starts the SDK, which also reads what LINE put into the address. Throws when that does not work. */
export async function connect(liffId: string): Promise<{ loggedIn: boolean; idToken: string | null }> {
  // The SDK itself waits for ever when LINE does not answer.
  const tooSlow = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("LIFF took too long")), TIME_LIMIT_MS));
  try {
    await Promise.race([liff.init({ liffId }), tooSlow]);
  } catch (err) {
    liff.logout(); // the next try starts afresh: a stored token that the SDK refuses once, it refuses for ever
    throw err;
  } finally {
    // LINE's one-time code must not stay in the address, the history or the next page's referrer.
    history.replaceState(null, "", "/login");
  }
  return { loggedIn: liff.isLoggedIn(), idToken: liff.getIDToken() };
}

/** Leaves for LINE and comes back to `path` with a new ID token. An old one is thrown away first: LIFF
 *  keeps using it although it expired after an hour. */
export function goToLine(path: string): void {
  liff.logout();
  if (liff.isInClient()) location.replace(path); // the LINE app signs in again by itself
  else liff.login({ redirectUri: location.origin + path });
}

/** Our own session has taken over: do not leave LINE's tokens in the storage of a browser that others
 *  may use too. (The LINE app needs them until it is closed.) */
export function forgetLine(): void {
  if (!liff.isInClient()) liff.logout();
}
