import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { devLoginAction } from "@/features/auth/actions";
import { getCurrentUser, listDevUsers } from "@/features/auth/dal";
import { lineLoginConfig } from "@/features/auth/line-config";
import type { MessageKey } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { SESSION_COOKIE } from "@/lib/security/session-cookie";
import { GoHome } from "@/components/auth/go-home";
import { LineSignIn } from "@/components/auth/line-sign-in";
import { LanguageButtons } from "@/components/i18n/language-buttons";
import { GuardCopy } from "@/components/offline/guard-copy";
import { LoginForm } from "@/components/shell/login-form";
import { BrandMark } from "@/components/ui/icons";

type Query = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("login.title") };
}

/** ?out=… : why the person is here after leaving on purpose. */
function goodbye(out: Query[string]): MessageKey {
  if (out === "left") return "login.left";
  if (out === "book") return "login.bookDeleted";
  return "login.signedOut";
}

/** Sign in without a tap? After a tap on the button (`start`), on the way back from LINE (`code`) and in
 *  the LINE app. Not after signing out, and not when the person said no on LINE's page (`error`). */
async function startsByItself({ out, error, start, code }: Query): Promise<boolean> {
  if (out || error) return false;
  const request = await headers();
  // Next.js swapped this page in without loading it. LINE's SDK needs a real page load, so wait for a tap.
  if (request.get("sec-fetch-dest") === "empty") return false;
  return Boolean(start || code) || /\bLine\//.test(request.get("user-agent") ?? "");
}

/** Signed out on purpose, here or on another device, or no longer in a book. Not when the 7 days of a session
 *  are over: then the cookie is gone by itself, and the saved trip stays for the same person. */
const hasSignedOut = async ({ out }: Query) => Boolean(out) || (await cookies()).has(SESSION_COOKIE);

/** All ways to sign in that exist here: LINE, and the demo sign-in where it is allowed. */
async function SignIn({ query }: { query: Query }) {
  const [{ t }, demoUsers, auto] = await Promise.all([getT(), listDevUsers(), startsByItself(query)]);
  const line = lineLoginConfig();
  return (
    <>
      {query.out && (
        <p role="status" className="note mb-6">
          {t(goodbye(query.out))}
        </p>
      )}
      {line && (
        <LineSignIn
          liffId={line.liffId}
          auto={auto}
          tapped={Boolean(query.start)}
          again={query.again === "code" ? "code" : query.again ? "token" : undefined}
        />
      )}
      {demoUsers.length > 0 && (
        <div className={line ? "mt-12" : undefined}>
          <p className="note mb-6">{t("login.devNotice")}</p>
          <LoginForm action={devLoginAction} users={demoUsers} />
        </div>
      )}
      {!line && demoUsers.length === 0 && <p className="font-medium">{t("login.notSetUp")}</p>}
    </>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [{ t }, user, query] = await Promise.all([getT(), getCurrentUser(), searchParams]);
  const signedOut = !user && (await hasSignedOut(query));
  return (
    // Hung from the top, not centred: the title stays in place while the steps below it change.
    <main className="mx-auto min-h-dvh w-full max-w-[26rem] px-[max(1.25rem,env(safe-area-inset-left))] pt-[max(2.5rem,16dvh)] pb-10">
      {signedOut && <GuardCopy me={null} />}
      <div className="mb-5 flex items-center justify-between">
        <BrandMark className="h-10 w-auto text-accent" />
        <LanguageButtons />
      </div>
      <h1 className="voice mb-2 text-[2rem] leading-[1.3] font-semibold">{t("app.name")}</h1>
      <p className="mb-8 text-soft">{t("login.tagline")}</p>
      {user ? <GoHome /> : <SignIn query={query} />}
    </main>
  );
}
