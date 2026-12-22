// Phone numbers shown with the chat's safety message. This is the ONE place to change them.
// Checked on 2026-12-22; check again once a year and before a public release:
//  - 1323  Thai Department of Mental Health, free, 24 hours
//          https://www.hfocus.org/content/2026/03/37246
//  - 1300  Thai Social Assistance Center (violence, abuse), free, 24 hours
//          https://findahelpline.com/organizations/1300-social-help-center-hotline-1300
//  - 191 police, 1669 ambulance (Thailand)
//          https://www.gov.uk/foreign-travel-advice/thailand/getting-help
//  - 110 police, 119 ambulance (Japan)  https://www.japan.travel/en/plan/hotline/
export const HELPLINES = {
  thMentalHealth: "1323",
  thAbuse: "1300",
  thPolice: "191",
  thAmbulance: "1669",
  jpPolice: "110",
  jpAmbulance: "119",
} as const;

export type HelplineKey = keyof typeof HELPLINES;
export type Helpline = { key: HelplineKey; phone: string };

const LIST = Object.entries(HELPLINES).map(([key, phone]) => ({ key, phone }) as Helpline);

/** The helplines whose number appears in a text, in reading order (used to draw call buttons). */
export function helplinesIn(text: string): Helpline[] {
  const numbers = new Set(text.match(/(?<!\d)\d{3,4}(?!\d)/g));
  return [...numbers].flatMap((n) => LIST.find((line) => line.phone === n) ?? []);
}
