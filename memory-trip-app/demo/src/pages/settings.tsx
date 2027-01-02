import { LOCALES } from "@/lib/i18n/config";
import { BinLink } from "@/components/bin/bin-link";
import { SettingsSection } from "@/components/settings/settings-section";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { PageHeader } from "@/components/ui/page-header";
import { resetDemoAction } from "../actions";
import { localeStore } from "../store";
import { demoText } from "../strings";
import { useTitle, useView } from "../view";

export function SettingsPage() {
  const { t, locale } = useView();
  useTitle(t("nav.settings"));
  const d = demoText[locale];
  return (
    <>
      <PageHeader title={t("nav.settings")} />
      <div className="flex flex-col gap-10">
        <SettingsSection id="set-lang" title={t("settings.language")} hint={t("settings.languageHint")}>
          <div className="flex flex-wrap gap-2">
            {LOCALES.map((code) => (
              <button
                key={code}
                type="button"
                lang={code}
                className="chip"
                aria-current={code === locale ? "true" : undefined}
                onClick={() => localeStore.set(code)}
              >
                {t(`settings.lang.${code}`)}
              </button>
            ))}
          </div>
        </SettingsSection>

        <SettingsSection id="set-ai" title={t("ai.title")} hint={t("ai.simple")} />

        <SettingsSection id="set-data" title={t("data.title")}>
          <BinLink t={t} />
        </SettingsSection>

        <SettingsSection id="set-demo" title={d.demoAccount} hint={d.demoAccountBody}>
          <p className="mb-3 text-soft">{d.storageNote}</p>
          <ConfirmDelete
            action={resetDemoAction}
            id="demo-reset"
            triggerLabel={d.resetTrigger}
            title={d.resetTitle}
            body={d.resetBody}
            confirmLabel={d.resetConfirm}
            pendingLabel={t("common.deleting")}
            cancelLabel={t("common.cancel")}
            triggerClassName="btn btn-secondary"
          />
        </SettingsSection>
      </div>
    </>
  );
}
