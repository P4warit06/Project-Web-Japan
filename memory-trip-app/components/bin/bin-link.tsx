import type { TFunction } from "@/lib/i18n";
import { LinkButton } from "@/components/ui/button";

/** In the settings: what the bin is, and the way there. */
export function BinLink({ t }: { t: TFunction }) {
  return (
    <div>
      <h3 className="font-semibold">{t("bin.title")}</h3>
      <p className="mb-3 max-w-[36rem] text-soft">{t("bin.settings")}</p>
      <LinkButton href="/bin" variant="secondary">
        {t("bin.open")}
      </LinkButton>
    </div>
  );
}
