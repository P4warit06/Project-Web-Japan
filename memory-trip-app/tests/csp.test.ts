import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "@/proxy";
import { contentSecurityPolicy } from "@/lib/security/csp";
import { SESSION_COOKIE } from "@/lib/security/session-cookie";

const parse = (policy: string) =>
  new Map(policy.split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)] as const));
const policyFor = (over: Partial<Parameters<typeof contentSecurityPolicy>[0]> = {}) =>
  parse(contentSecurityPolicy({ nonce: "abc123==", isLoginPage: false, isDev: false, ...over }));

describe("the policy of a page", () => {
  it("runs only scripts with the nonce of this page load, and what they load themselves", () => {
    expect(policyFor().get("script-src")).toEqual(["'nonce-abc123=='", "'strict-dynamic'"]);
  });

  it("allows only our own site, except where a line says otherwise", () => {
    const policy = policyFor();
    expect(policy.get("default-src")).toEqual(["'self'"]);
    expect(policy.get("connect-src")).toEqual(["'self'"]);
    expect(policy.get("img-src")).toEqual(["'self'", "blob:"]);
    expect(policy.get("style-src")).toEqual(["'self'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
    expect(policy.get("worker-src")).toEqual(["'self'"]);
    for (const off of ["object-src", "base-uri", "frame-ancestors"]) expect(policy.get(off)).toEqual(["'none'"]);
  });

  it("allows inline styles as attributes only, and nothing unsafe for scripts", () => {
    const unsafe = [...policyFor()].filter(([, values]) => values.some((v) => v.startsWith("'unsafe")));
    expect(unsafe).toEqual([["style-src-attr", ["'unsafe-inline'"]]]);
  });

  it("lets only the login page talk to LINE, and only to exact hosts", () => {
    const login = policyFor({ isLoginPage: true });
    expect(login.get("connect-src")).toContain("https://api.line.me");
    for (const host of login.get("connect-src")!.slice(1)) expect(host).toMatch(/^https:\/\/[a-z0-9.-]+$/);
    login.delete("connect-src");
    const other = policyFor();
    other.delete("connect-src");
    expect([...login]).toEqual([...other]);
  });

  it("is looser in development, for React's messages and the development tools only", () => {
    const dev = policyFor({ isDev: true });
    expect(dev.get("script-src")).toEqual(["'nonce-abc123=='", "'strict-dynamic'", "'unsafe-eval'"]);
    expect(dev.get("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
  });
});

const HEADER = "content-security-policy";
const ask = (path: string, { signedIn = true, ...init }: { signedIn?: boolean; method?: string; dest?: string; mode?: string; action?: boolean } = {}) => {
  const headers = new Headers({ "sec-fetch-dest": init.dest ?? "document", "sec-fetch-mode": init.mode ?? "navigate" });
  if (init.action) headers.set("next-action", "id");
  if (signedIn) headers.set("cookie", `${SESSION_COOKIE}=x`);
  return proxy(new NextRequest(`https://book.example${path}`, { method: init.method, headers }));
};

describe("proxy", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("gives a page the same policy it hands to Next.js, with a new nonce every time", () => {
    vi.stubEnv("NODE_ENV", "production");
    const [a, b] = [ask("/trips"), ask("/trips")].map((res) => {
      const policy = res.headers.get(HEADER);
      expect(policy).toBe(res.headers.get(`x-middleware-request-${HEADER}`));
      return parse(policy!).get("script-src")![0];
    });
    expect(a).toMatch(/^'nonce-[A-Za-z0-9+/]{22}=='$/); // 16 random bytes
    expect(a).not.toBe(b);
  });

  it("lets the login page talk to LINE, and no other page", () => {
    expect(ask("/login", { signedIn: false }).headers.get(HEADER)).toContain("https://api.line.me");
    for (const path of ["/", "/trips", "/settings", "/login/x"]) expect(ask(path).headers.get(HEADER)).not.toContain("https:");
  });

  it("makes the router load the login page as a new page, so that its own policy counts", () => {
    const res = ask("/login", { signedIn: false, dest: "empty" });
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    // The form on the login page is sent in the background too: it must get through.
    expect(ask("/login", { signedIn: false, dest: "empty", method: "POST" }).status).toBe(200);
    expect(ask("/trips", { dest: "empty" }).status).toBe(200);
  });

  it("makes the browser forget what it has kept, on the page after signing out only", () => {
    const wipes = (path: string, signedIn = false) => ask(path, { signedIn }).headers.get("clear-site-data");
    expect(wipes("/login?out=1")).toBe('"cache", "storage"');
    expect(wipes("/login?out=left")).toBe('"cache", "storage"');
    expect(wipes("/login")).toBeNull();
    expect(wipes("/login?out=1", true)).toBeNull(); // a link that somebody else has sent
    expect(wipes("/trips?out=1", true)).toBeNull();
  });

  it("sends people without a session to the login page, and tells scripts 401", () => {
    expect(ask("/trips", { signedIn: false }).headers.get("location")).toBe("https://book.example/login");
    const download = ask("/api/export", { signedIn: false, method: "POST" }); // a plain form
    expect([download.status, download.headers.get("location")]).toEqual([303, "https://book.example/login"]);
    expect(ask("/api/media", { signedIn: false, method: "POST", dest: "empty", mode: "cors" }).status).toBe(401);
    expect(ask("/api/media/x", { signedIn: false, dest: "image", mode: "no-cors" }).status).toBe(401);
    // An action answers for itself: features/*/actions.ts all check the session.
    expect(ask("/trips/new", { signedIn: false, method: "POST", action: true }).status).toBe(200);
    expect(ask("/api/line/webhook", { signedIn: false, method: "POST" }).status).toBe(200);
  });

  it("runs for every page and API call, also for addresses with a dot, but not for static files", () => {
    const runs = (url: string) => unstable_doesMiddlewareMatch({ config, url });
    for (const url of ["/", "/login", "/saved", "/trips/a.b", "/no-such-file.txt", "/api/media/x", "/icon.svg/x", "/iconXsvg", "/x/sw.js", "/sw.js/x"]) expect(runs(url)).toBe(true);
    // The browser asks for these without cookies.
    for (const url of ["/_next/static/chunks/a.js", "/icon.svg", "/apple-icon.png", "/app-icon-192.png", "/app-icon-full.png", "/manifest.webmanifest", "/sw.js"]) expect(runs(url)).toBe(false);
  });
});
