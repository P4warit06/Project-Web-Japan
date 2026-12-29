import Link from "next/link";
import { searchHref } from "@/features/search/address";

/** A tag that leads to all memories with it. The size is for thumbs, so it can stand in a line of tags. */
export function TagLink({ tag }: { tag: string }) {
  return (
    <Link
      href={searchHref({ tag })}
      prefetch={false} // a page of memories has dozens of them
      className="inline-flex min-h-11 min-w-11 items-center text-soft underline underline-offset-2 [overflow-wrap:anywhere] hover:text-ink"
    >
      #{tag}
    </Link>
  );
}
