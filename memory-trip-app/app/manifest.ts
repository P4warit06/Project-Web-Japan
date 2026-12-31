import type { MetadataRoute } from "next";
import { createT } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";

/** What the app is called and looks like on the home screen of a phone. The browser asks for it without
 *  cookies, so it is the same for everybody. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest */
export default function manifest(): MetadataRoute.Manifest {
  const t = createT(DEFAULT_LOCALE);
  return {
    id: "/",
    start_url: "/",
    display: "standalone",
    lang: DEFAULT_LOCALE,
    name: t("app.name"),
    short_name: t("app.name"),
    description: t("app.description"),
    background_color: "#f4f4f1",
    theme_color: "#f4f4f1",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      // Without round corners: Android cuts it into its own shape.
      { src: "/app-icon-full.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
