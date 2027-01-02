"use client";

import { useFormStatus } from "react-dom";
import { buttonClass } from "./button";

/** Submit button for any <form action>. Shows a pending label and blocks double taps. */
export function SubmitButton({
  label,
  pendingLabel,
  variant = "primary",
  className = "",
  pending: isSaving,
  describedBy,
}: {
  label: string;
  pendingLabel: string;
  variant?: "primary" | "danger" | "secondary";
  className?: string;
  /** From useSave. Without it the button asks the form around it. */
  pending?: boolean;
  /** The id of what it is about, where there are several of these buttons. */
  describedBy?: string;
}) {
  const status = useFormStatus();
  const pending = isSaving ?? status.pending;
  return (
    <button
      type="submit"
      className={buttonClass(variant, className)}
      disabled={pending}
      aria-disabled={pending}
      aria-describedby={describedBy}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}
