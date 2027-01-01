import type { BookPeople } from "@/features/invite/types";
import type { TFunction } from "@/lib/i18n";
import { JoinRequest } from "./join-request";

/** On top of the home page: somebody wants to join, or the other person has just left. Nobody looks into
 *  the settings by chance. */
export function PartnerNotice({ people: { joinRequest, partnerLeftRecently }, t }: { people: BookPeople; t: TFunction }) {
  return (
    <>
      <JoinRequest request={joinRequest} />
      {partnerLeftRecently && <p className="note">{t("partner.left")}</p>}
    </>
  );
}
