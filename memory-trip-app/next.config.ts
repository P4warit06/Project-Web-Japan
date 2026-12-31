import type { NextConfig } from "next";

// Sent with every answer. The Content-Security-Policy is different for every page load: see proxy.ts.
const securityHeaders = [
  // Browsers guessing that an uploaded file is a web page and running it.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites showing this one in a frame, to trick people into clicking something here.
  { key: "X-Frame-Options", value: "DENY" },
  // Page addresses, which contain IDs, being told to other sites. ("no-referrer" would break our forms: the
  // browser then hides the origin that Server Actions check.)
  { key: "Referrer-Policy", value: "same-origin" },
  // Injected code asking for the camera, the microphone or the position.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // A site that opened this one in a new window keeping control over that window.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Other sites loading our photos and pages into theirs.
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // Search engines listing a private book.
  { key: "X-Robots-Tag", value: "noindex" },
];

// The first request of a visit going out unencrypted, where a network could change it: https only, for two years.
const httpsOnly = { key: "Strict-Transport-Security", value: "max-age=63072000" };

// The service worker may ask our own site for pages, and nothing else. A new version counts at once.
const serviceWorker = [
  { key: "Content-Security-Policy", value: "default-src 'none'; connect-src 'self'" },
  { key: "Cache-Control", value: "no-cache" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const headers = process.env.NODE_ENV === "production" ? [...securityHeaders, httpsOnly] : securityHeaders;
    return [
      { source: "/:path*", headers },
      { source: "/sw.js", headers: serviceWorker },
    ];
  },
};

export default nextConfig;
