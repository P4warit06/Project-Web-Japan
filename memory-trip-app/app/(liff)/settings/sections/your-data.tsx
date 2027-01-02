import { headers } from "next/headers";
import { PHOTOS_PER_PART } from "@/features/privacy/export-parts";
import { getBookState, getDownloadBlocks, getPhotoTotals, wasDeclined } from "@/features/privacy/service";
import { DATA_SECTION_ID } from "@/features/privacy/types";
import { getT } from "@/lib/i18n/server";
import { BinLink } from "@/components/bin/bin-link";
import { SavedTrip } from "@/components/offline/saved-trip";
import { DataMessage } from "@/components/privacy/data-message";
import { DeletionRequest } from "@/components/privacy/deletion-request";
import { Download } from "@/components/privacy/download";
import { LeaveOrDelete } from "@/components/privacy/leave-or-delete";
import { SettingsSection } from "@/components/settings/settings-section";

/** Download everything, leave the book, delete the book. */
export async function YourDataSection() {
  const [{ t, locale }, { partnerName: partner, deletionRequest: request }, declined, photos, blocks, address] = await Promise.all([
    getT(),
    getBookState(),
    wasDeclined(),
    getPhotoTotals(),
    getDownloadBlocks(),
    pageAddress(),
  ]);
  return (
    <SettingsSection id={DATA_SECTION_ID} title={t("data.title")} hint={t("data.hint")}>
      <DataMessage partner={partner ?? ""} />
      <div className="flex flex-col gap-6">
        {request && partner !== null && <DeletionRequest request={request} partner={partner} t={t} locale={locale} />}
        {declined && partner !== null && <p className="note max-w-[36rem]">{t("data.request.declined", { partner })}</p>}
        <SavedTrip />
        <BinLink t={t} />
        <Download photos={photos.count} bytes={photos.bytes} blocks={photos.count > PHOTOS_PER_PART ? blocks : []} address={address} t={t} locale={locale} />
        <LeaveOrDelete partner={partner} myPhotos={photos.mine} canAsk={!request} t={t} locale={locale} />
      </div>
    </SettingsSection>
  );
}

/** For opening this page in another browser. */
async function pageAddress(): Promise<string> {
  const request = await headers();
  return `${request.get("x-forwarded-proto") ?? "https"}://${request.get("host")}/settings`;
}
