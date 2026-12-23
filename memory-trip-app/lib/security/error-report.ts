// What the log may say about an error. Its message can hold anything: a title someone wrote, a name, a key.
// So only its kind, codes of a known shape and places in our code get through.

const KIND = /^[A-Za-z]+$/; // TypeError, PrismaClientKnownRequestError
const CODE = /^(P\d{4}|E[A-Z_]+)$/; // P2002 (https://www.prisma.io/docs/orm/v7/reference/error-reference), ECONNREFUSED
const DIGEST = /^\d+(@E\d+)?$/; // the number the error page shows, to find the same error in the log
const PLACE = /^\s+at .*:\d+:\d+\)?$/; // at save (/var/task/.next/server/chunks/trips.js:1:315)
const FOREIGN = /node_modules|node:/;
const MAX_PLACES = 5;

const ifShaped = (value: unknown, shape: RegExp) => (typeof value === "string" && shape.test(value) ? value : "");

/** "PrismaClientKnownRequestError P2002 1904029139" */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const { name, code, digest } = error as Error & { code?: unknown; digest?: unknown };
  return [ifShaped(name, KIND) || "Error", ifShaped(code, CODE), ifShaped(digest, DIGEST)].filter(Boolean).join(" ");
}

/** Where in our own code it happened: the "at …" lines of the stack, which follow the message. */
function placesOf({ stack = "", message }: Error): string[] {
  const start = stack.indexOf(message);
  if (start < 0) return []; // the message was changed later, so nobody can tell text and places apart
  return stack
    .slice(start + message.length)
    .split("\n")
    .filter((line) => PLACE.test(line) && !FOREIGN.test(line))
    .slice(0, MAX_PLACES);
}

/** Wraps console.error so that errors, and other objects, lose everything personal before they are printed. */
export function withoutDetails(print: typeof console.error): typeof console.error {
  const safe = (value: unknown) => (value instanceof Error ? [describeError(value), ...placesOf(value)].join("\n") : "unknown error");
  return (...values) => print(...values.map((value) => (typeof value === "object" && value !== null ? safe(value) : value)));
}

/** One line about a failed request. `routePath` is the pattern ("/trips/[tripId]"), never the address. */
export const requestErrorLine = (error: unknown, method: string, route: { routePath: string; routeType: string }) =>
  `request failed: ${method} ${route.routePath} (${route.routeType}) ${describeError(error)}`;
