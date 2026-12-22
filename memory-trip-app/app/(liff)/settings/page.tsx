import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/page-header";
import { AccountSection } from "./sections/account";
import { ChatbotSection } from "./sections/chatbot";
import { LanguageSection } from "./sections/language";
import { PartnerSection } from "./sections/partner";
import { YourDataSection } from "./sections/your-data";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("nav.settings") };
}

// Each section reads its own data; they load at the same time.
export default async function SettingsPage() {
  const { t } = await getT();
  return (
    <>
      <PageHeader title={t("nav.settings")} />
      <div className="flex flex-col gap-10">
        <LanguageSection />
        <PartnerSection />
        <ChatbotSection />
        <YourDataSection />
        <AccountSection />
      </div>
    </>
  );
}
