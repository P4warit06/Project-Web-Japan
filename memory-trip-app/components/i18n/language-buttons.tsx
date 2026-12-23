import { setLocaleAction } from "@/lib/i18n/actions";
import { LOCALES } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";

/** The language of the whole app. Changing it keeps what is typed elsewhere on the page. */
export async function LanguageButtons() {
  const { t, locale } = await getT();
  return (
    <form action={setLocaleAction} aria-label={t("settings.language")} className="flex flex-wrap gap-2">
      {LOCALES.map((code) => (
        <button
          key={code}
          type="submit"
          name="locale"
          value={code}
          lang={code}
          className="chip"
          aria-current={code === locale ? "true" : undefined}
        >
          {t(`settings.lang.${code}`)}
        </button>
      ))}
    </form>
  );
}
