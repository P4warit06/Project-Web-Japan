// The Content-Security-Policy of our pages: the list of what a page may load, run and talk to. If someone's
// text ever ended up in a page as code, the browser would refuse to run it or to send anything elsewhere.
// https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP

/** Where LINE's sign-in code sends requests; only the login page may. To add or remove one, change one line.
 *  Going to LINE to sign in is a page change, which this policy does not restrict. A script that LINE's code
 *  loads itself (static.line-scdn.net, only in old LINE apps on Android) needs no entry: see 'strict-dynamic'.
 *  LINE's statistics (uts-front.line-apps.com) stay out. */
const LINE_SIGN_IN_HOSTS = [
  "https://api.line.me", // finishes the sign-in and checks it
];

export type PolicyOptions = {
  /** Random, new for every page load. Next.js puts it on its own scripts. */
  nonce: string;
  isLoginPage: boolean;
  isDev: boolean;
};

export function contentSecurityPolicy({ nonce, isLoginPage, isDev }: PolicyOptions): string {
  return [
    "default-src 'self'",
    // Only scripts with the nonce, and what those load themselves. React's error messages in development need eval.
    `script-src 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Development tools add <style> elements.
    `style-src 'self'${isDev ? " 'unsafe-inline'" : ""}`,
    // Trip colours, photo proportions and the start of animations are style="" attributes in our HTML. An
    // attribute styles its own element only and can load nothing from elsewhere (see img-src).
    "style-src-attr 'unsafe-inline'",
    // blob: is a picture picked for upload, read by browsers that cannot decode it any other way.
    "img-src 'self' blob:",
    `connect-src ${["'self'", ...(isLoginPage ? LINE_SIGN_IN_HOSTS : [])].join(" ")}`,
    // The one that shows a saved trip without internet: public/sw.js.
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
