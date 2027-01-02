"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { m } from "motion/react";
import {
  BrandMark,
  ChatIcon,
  HomeIcon,
  GalleryIcon,
  MemoriesIcon,
  PlacesIcon,
  SettingsIcon,
  TripsIcon,
} from "@/components/ui/icons";

export type TabKey = "home" | "trips" | "memories" | "gallery" | "places" | "chat" | "settings";

// Seven destinations do not fit a 360px bar with 44px+ targets and Thai labels, so phones get
// five tabs. The other two are reached from another page, and light up that page's tab while
// open (`onPhones`): Places from Trips, Chat from Home. The desktop bar has room for all seven.
// `also`: pages that belong to it and have an address of their own.
const TABS: { key: TabKey; href: string; also?: string; Icon: typeof HomeIcon; onPhones?: TabKey }[] = [
  { key: "home", href: "/", Icon: HomeIcon },
  { key: "trips", href: "/trips", also: "/years", Icon: TripsIcon },
  { key: "memories", href: "/memories", Icon: MemoriesIcon },
  { key: "gallery", href: "/gallery", Icon: GalleryIcon },
  { key: "places", href: "/places", Icon: PlacesIcon, onPhones: "trips" },
  { key: "chat", href: "/chat", Icon: ChatIcon, onPhones: "home" },
  { key: "settings", href: "/settings", Icon: SettingsIcon },
];

/** Bottom tab bar on phones; on wide screens a top bar like a website: name on the left, links
 *  in the middle, one button on the right, a 3px ink line above. Labels arrive translated. */
export function TabBar({
  labels,
  navLabel,
  brand,
  cta,
}: {
  labels: Record<TabKey, string>;
  navLabel: string;
  brand: string;
  /** The one primary action, shown on the right of the top bar. */
  cta: { href: string; label: string };
}) {
  const pathname = usePathname();
  const isActive = ({ href, also }: (typeof TABS)[number]) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href) || (also !== undefined && pathname.startsWith(also));
  return (
    <nav
      aria-label={navLabel}
      className="fixed inset-x-0 bottom-0 z-20 print:hidden border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)] lg:top-0 lg:bottom-auto lg:h-[var(--nav-h)] lg:border-t-[3px] lg:border-t-ink lg:border-b lg:border-b-rule lg:bg-paper lg:pb-0"
    >
      <div className="mx-auto lg:flex lg:h-full lg:max-w-[84rem] lg:items-center lg:justify-between lg:gap-6 lg:px-8">
        <Link href="/" className="hidden min-h-11 shrink-0 items-center gap-2.5 text-ink lg:flex" aria-label={brand}>
          <BrandMark className="text-accent" />
          <span className="display text-[1.875rem] leading-none">{brand}</span>
        </Link>
        <ul className="grid grid-cols-5 lg:flex lg:items-center lg:gap-1">
          {TABS.map((tab) => {
            const { key, href, Icon, onPhones } = tab;
            const active = isActive(tab);
            const mobileActive = active || TABS.some((other) => other.onPhones === key && isActive(other));
            return (
              <li key={key} className={onPhones ? "hidden lg:block" : undefined}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`relative isolate flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 px-1 text-xs leading-tight font-medium lg:min-h-11 lg:flex-row lg:rounded-[var(--radius-control)] lg:px-3 lg:text-base xl:px-4 ${
                    active
                      ? "text-accent lg:text-ink lg:font-semibold"
                      : mobileActive
                        ? "text-accent lg:text-soft lg:hover:text-ink"
                        : "text-soft hover:text-ink"
                  }`}
                >
                  {active && (
                    // The grey pill slides from the old link to the new one (a layout animation).
                    <m.span
                      layoutId="nav-pill"
                      aria-hidden="true"
                      className="absolute inset-0 -z-10 hidden rounded-[var(--radius-control)] bg-surface-2 lg:block"
                      transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    />
                  )}
                  {mobileActive && (
                    <span aria-hidden="true" className="absolute top-0 h-[3px] w-9 rounded-b-full bg-accent lg:hidden" />
                  )}
                  <Icon className="h-6 w-6 shrink-0 lg:hidden" />
                  <span className="max-w-full truncate">{labels[key]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="hidden shrink-0 lg:block">
          <Link href={cta.href} className="btn btn-primary">
            {cta.label}
          </Link>
        </div>
      </div>
    </nav>
  );
}
