import { lineLoginConfig } from "@/features/auth/line-config";
import { getBookPeople } from "@/features/invite/service";
import { getT } from "@/lib/i18n/server";
import { InvitePartner } from "@/components/auth/invite-partner";
import { JoinRequest } from "@/components/auth/join-request";
import { SettingsSection } from "@/components/settings/settings-section";

/** Who shares this book, inviting the second person, and saying yes or no to them. */
export async function PartnerSection() {
  const [{ t }, { names, joinRequest, inviteWaiting, partnerLeft }] = await Promise.all([getT(), getBookPeople()]);
  const alone = names.length === 1;
  const [a, b] = names;
  const line = lineLoginConfig();
  return (
    <SettingsSection
      id="set-partner"
      title={t("partner.title")}
      hint={alone ? t(partnerLeft ? "partner.left" : "partner.alone") : t("partner.both", { a, b })}
    >
      <JoinRequest request={joinRequest} />
      {alone && !joinRequest && line && (
        <InvitePartner waiting={inviteWaiting} appLink={`https://liff.line.me/${line.liffId}`} />
      )}
      {alone && !line && <p>{t("login.notSetUp")}</p>}
    </SettingsSection>
  );
}
