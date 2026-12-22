import { setLocaleAction } from "@/lib/i18n/actions";
import { LOCALES } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { SettingsSection } from "@/components/settings/settings-section";

export async function LanguageSection() {
  const { t, locale } = await getT();
  return (
    <SettingsSection id="set-lang" title={t("settings.language")} hint={t("settings.languageHint")}>
      <form action={setLocaleAction} className="flex flex-wrap gap-2">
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
    </SettingsSection>
  );
}
