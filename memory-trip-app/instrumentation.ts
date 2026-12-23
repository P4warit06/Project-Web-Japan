// Next.js calls these: once when the server starts, and for every error during a request.
// https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation
import type { Instrumentation } from "next";
import { requestErrorLine, withoutDetails } from "@/lib/security/error-report";

export function register() {
  // Next.js also prints every error itself, message and all, and has no setting to stop that.
  if (process.env.NODE_ENV === "production") console.error = withoutDetails(console.error);
}

export const onRequestError: Instrumentation.onRequestError = (error, request, context) =>
  console.error(requestErrorLine(error, request.method, context));
