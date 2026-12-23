import { getT } from "@/lib/i18n/server";
import { LanguageButtons } from "@/components/i18n/language-buttons";
import { SettingsSection } from "@/components/settings/settings-section";

export async function LanguageSection() {
  const { t } = await getT();
  return (
    <SettingsSection id="set-lang" title={t("settings.language")} hint={t("settings.languageHint")}>
      <LanguageButtons />
    </SettingsSection>
  );
}
