// Pure: the form offers the same days that the server takes.
import { addDays, addYears } from "@/features/dashboard/days";

const YEARS_AHEAD = 10;

/** The first and the last day that a letter written today can be for. */
export const daysToChoose = (today: string) => ({ first: addDays(today, 1), last: addYears(today, YEARS_AHEAD) });
