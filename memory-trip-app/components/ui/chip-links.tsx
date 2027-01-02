import Link from "next/link";
import { useId } from "react";

/** The same page with more or with less on it: one link for each choice. `showLabel`: if the page does not say what they
 *  are about. */
export function ChipLinks({
  label,
  showLabel = false,
  links,
}: {
  label: string;
  showLabel?: boolean;
  links: { href: string; name: string; isCurrent: boolean }[];
}) {
  const id = useId();
  return (
    <nav aria-labelledby={id}>
      <p id={id} hidden={!showLabel} className="mb-2 font-medium">
        {label}
      </p>
      <ul className="flex flex-wrap gap-2">
        {links.map(({ href, name, isCurrent }) => (
          <li key={href}>
            <Link href={href} aria-current={isCurrent ? "true" : undefined} className="chip tabular-nums">
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
