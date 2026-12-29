import Link from "next/link";
import type { TFunction } from "@/lib/i18n";
import { SearchIcon } from "@/components/ui/icons";

/** The way to the search page. The bar at the bottom of a phone has no room for it. */
export function SearchLink({ t, className = "" }: { t: TFunction; className?: string }) {
  return (
    <Link href="/search" className={`btn btn-ghost ${className}`}>
      <SearchIcon className="h-5 w-5" />
      {t("search.title")}
    </Link>
  );
}
