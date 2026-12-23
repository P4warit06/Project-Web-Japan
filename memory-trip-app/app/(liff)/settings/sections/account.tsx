import { logoutAction } from "@/features/auth/actions";
import { requireMember } from "@/features/auth/dal";
import { getT } from "@/lib/i18n/server";
import { SettingsSection } from "@/components/settings/settings-section";
import { SubmitButton } from "@/components/ui/submit-button";

export async function AccountSection() {
  const [{ t }, user] = await Promise.all([getT(), requireMember()]);
  return (
    <SettingsSection
      id="set-account"
      title={t("settings.account")}
      hint={
        <>
          {t("settings.signedInAs")} <strong className="voice font-semibold text-ink">{user.displayName}</strong>
        </>
      }
    >
      <form action={logoutAction}>
        <SubmitButton label={t("settings.logout")} pendingLabel={t("settings.loggingOut")} variant="secondary" />
        <p className="mt-2 text-sm text-soft">{t("settings.logoutHint")}</p>
      </form>
    </SettingsSection>
  );
}
