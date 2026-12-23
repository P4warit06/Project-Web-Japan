"use client";

import { useEffect, useRef, useState } from "react";
import { signIn, type AskedAgain, type SignInStep } from "@/features/auth/line-client";
import { buttonClass } from "@/components/ui/button";
import { useT } from "@/components/i18n/locale-provider";
import { JoinForm } from "./join-form";

/** A plain form, no script: a tap loads /login afresh, with a clean address, and that page goes to LINE. */
function LineButton({ label }: { label: string }) {
  return (
    <form action="/login">
      <button name="start" value="line" className={buttonClass("primary", "w-full")}>
        {label}
      </button>
    </form>
  );
}

/** Signing in with LINE. With `auto` it starts by itself, otherwise it waits for a tap on the button. */
export function LineSignIn({
  liffId,
  auto,
  tapped,
  again,
}: {
  liffId: string;
  auto: boolean;
  tapped: boolean;
  /** Why LINE was asked a second time, see signIn. */
  again?: AskedAgain;
}) {
  const t = useT();
  const [step, setStep] = useState<SignInStep>({ kind: auto ? "connecting" : "button" });

  const block = useRef<HTMLDivElement>(null);
  const showAsked = () => {
    setStep({ kind: "asked" });
    block.current?.focus(); // the form goes away: a screen reader goes on here
  };

  const started = useRef(false); // React may run effects twice; LINE's one-time code works once
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    void signIn(liffId, { tapped, again }).then(setStep);
  }, [auto, liffId, tapped, again]);

  // "Back" from LINE's page can bring this page back exactly as it was left: connecting, for ever.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => event.persisted && location.replace("/login");
    addEventListener("pageshow", onShow);
    return () => removeEventListener("pageshow", onShow);
  }, []);

  return (
    <div ref={block} tabIndex={-1} aria-live="polite">
      {step.kind === "connecting" && (
        <p className="font-medium">
          {t("login.connecting")}
          <span className="caret" aria-hidden="true" />
        </p>
      )}
      {step.kind === "button" && <LineButton label={t("login.withLine")} />}
      {step.kind === "code" && <JoinForm idToken={step.idToken} codeLost={step.codeLost} onAsked={showAsked} />}
      {step.kind === "asked" && (
        <>
          <p className="mb-5 font-medium">{t("login.asked")}</p>
          <LineButton label={t("login.lookAgain")} />
        </>
      )}
      {step.kind === "failed" && (
        <>
          <p className="mb-5 font-medium text-danger">{t(step.error)}</p>
          <LineButton label={t("error.retry")} />
        </>
      )}
    </div>
  );
}
