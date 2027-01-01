"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Two or three pages that belong together. Labels arrive translated. */
export function PageTabs({ label, tabs }: { label: string; tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="mt-4 border-b border-rule">
      <ul className="flex flex-wrap">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href} className="grow sm:grow-0">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px flex min-h-12 items-center justify-center border-b-[3px] px-1 text-center leading-tight sm:px-5 ${
                  active ? "border-accent font-semibold text-ink" : "border-transparent text-soft hover:text-ink"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
