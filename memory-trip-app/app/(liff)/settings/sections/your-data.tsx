import { getBookState, getPhotoTotals } from "@/features/privacy/service";
import { DATA_SECTION_ID } from "@/features/privacy/types";
import { getT } from "@/lib/i18n/server";
import { DataMessage } from "@/components/privacy/data-message";
import { DeletionRequest } from "@/components/privacy/deletion-request";
import { Download } from "@/components/privacy/download";
import { LeaveOrDelete } from "@/components/privacy/leave-or-delete";
import { SettingsSection } from "@/components/settings/settings-section";

/** Download everything, leave the book, delete the book. */
export async function YourDataSection() {
  const [{ t, locale }, { partnerName: partner, deletionRequest: request }, photos] = await Promise.all([
    getT(),
    getBookState(),
    getPhotoTotals(),
  ]);
  return (
    <SettingsSection id={DATA_SECTION_ID} title={t("data.title")} hint={t("data.hint")}>
      <DataMessage />
      <div className="flex flex-col gap-6">
        {request && partner && <DeletionRequest request={request} partner={partner} t={t} locale={locale} />}
        <Download photos={photos.count} bytes={photos.bytes} t={t} locale={locale} />
        <LeaveOrDelete partner={partner} myPhotos={photos.mine} canAsk={!request} t={t} locale={locale} />
      </div>
    </SettingsSection>
  );
}
