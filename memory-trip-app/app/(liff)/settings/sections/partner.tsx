import { lineLoginConfig } from "@/features/auth/line-config";
import { getBookPeople } from "@/features/invite/service";
import { getT } from "@/lib/i18n/server";
import { InvitePartner } from "@/components/auth/invite-partner";
import { SettingsSection } from "@/components/settings/settings-section";

/** Who shares this book, and inviting the second person. */
export async function PartnerSection() {
  const [{ t }, { names, inviteWaiting }] = await Promise.all([getT(), getBookPeople()]);
  const [a, b] = names;
  const line = lineLoginConfig();
  return (
    <SettingsSection id="set-partner" title={t("partner.title")} hint={b ? t("partner.both", { a, b }) : t("partner.alone")}>
      {!b && line && <InvitePartner waiting={inviteWaiting} appLink={`https://liff.line.me/${line.liffId}`} />}
      {!b && !line && <p>{t("login.notSetUp")}</p>}
    </SettingsSection>
  );
}
