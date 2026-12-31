import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai_Looped, Taviraj } from "next/font/google";
import localFont from "next/font/local";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { MotionProvider } from "@/components/motion/motion-provider";
import { getT } from "@/lib/i18n/server";
import "@fontsource/dseg7-classic/latin-400.css"; // the orange date imprint on photo prints
import "./globals.css";

// `preload: false` on all four: the browser loads only the files that the text on a page needs. Loading all 11 ahead
// of time (155 KB) made the first photo a second later on a slow phone.

// Both families carry real Thai AND Latin glyphs (Geist has no Thai).
// Noto Sans Thai Looped = interface: the looped (traditional) Thai style reads easily at small sizes.
// Taviraj (serif) = the couple's own words, like the printed captions of a photo album.
const uiThai = Noto_Sans_Thai_Looped({
  variable: "--font-ui-thai",
  subsets: ["thai"],
  weight: ["400", "500", "600"],
  display: "swap",
  preload: false,
});

// The next two are Japanese fonts, used for their Latin letters only. Not from next/font/google: it
// cuts a Japanese font into about 120 files per weight and preloads them all (3 MB on every first visit).

// Latin letters of the interface: Zen Kaku Gothic New, a Japanese-designed gothic (fits a Japan trip book).
// Thai glyphs fall back to the looped face above.
const uiLatin = localFont({
  variable: "--font-ui-latin",
  src: [
    { path: "../node_modules/@fontsource/zen-kaku-gothic-new/files/zen-kaku-gothic-new-latin-400-normal.woff2", weight: "400" },
    { path: "../node_modules/@fontsource/zen-kaku-gothic-new/files/zen-kaku-gothic-new-latin-500-normal.woff2", weight: "500" },
    { path: "../node_modules/@fontsource/zen-kaku-gothic-new/files/zen-kaku-gothic-new-latin-700-normal.woff2", weight: "700" },
  ],
  display: "swap",
  preload: false,
});

// Big headlines (Latin): Shippori Mincho, a mincho (the serif of Japanese print), like a book title.
// Thai headlines fall back to Taviraj.
const display = localFont({
  variable: "--font-display-latin",
  src: "../node_modules/@fontsource/shippori-mincho/files/shippori-mincho-latin-600-normal.woff2",
  weight: "600",
  adjustFontFallback: "Times New Roman",
  display: "swap",
  preload: false,
});

const voice = Taviraj({
  variable: "--font-voice",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    title: { default: t("app.name"), template: `%s | ${t("app.name")}` },
    description: t("app.description"),
    applicationName: t("app.name"),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f1" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1d20" },
  ],
  colorScheme: "light dark",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale } = await getT();
  return (
    <html lang={locale} className={`${uiThai.variable} ${uiLatin.variable} ${display.variable} ${voice.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <LocaleProvider locale={locale}>
          <MotionProvider>{children}</MotionProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
