import type { BookPeople } from "@/features/invite/types";
import type { TFunction } from "@/lib/i18n";
import { JoinRequest } from "./join-request";

/** On top of the home page: somebody wants to join, or the other person has just left. Nobody looks into
 *  the settings by chance. The margin is the one of DeletionNotice. */
export function PartnerNotice({ people: { joinRequest, partnerLeftRecently }, t }: { people: BookPeople; t: TFunction }) {
  return (
    <div className="mb-[calc(3rem+env(safe-area-inset-top))] flex flex-col gap-3 empty:hidden lg:mb-[4.5rem]">
      <JoinRequest request={joinRequest} />
      {partnerLeftRecently && <p className="note">{t("partner.left")}</p>}
    </div>
  );
}
