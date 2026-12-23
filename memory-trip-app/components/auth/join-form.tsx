"use client";

import { useActionState } from "react";
import { join } from "@/features/auth/line-client";
import { initialFormState, type FormState } from "@/features/common/types";
import { useT } from "@/components/i18n/locale-provider";
import { FormFrame, TextField, useFieldError } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/submit-button";

/** For someone LINE knows but the book does not: "enter your invite code". */
export function JoinForm({ idToken, codeLost, onAsked }: {
  idToken: string;
  codeLost: boolean;
  /** The code was right. Now the other person has to say yes. */
  onAsked: () => void;
}) {
  const t = useT();
  const [state, action] = useActionState(async (_prev: FormState, form: FormData): Promise<FormState> => {
    const code = String(form.get("code")).trim();
    const error = code ? await join(idToken, code) : "errors.required";
    if (error === "login.asked") {
      onAsked();
      return initialFormState;
    }
    const aboutTheCode = error === "login.wrongCode" || error === "errors.required";
    return { ok: false, values: { code }, ...(aboutTheCode ? { fieldErrors: { code: error } } : { formError: error }) };
  }, initialFormState);
  const errorOf = useFieldError(state);
  return (
    <>
      <h2 className="voice mb-1 text-xl font-semibold">{t("login.notMember")}</h2>
      <p className="mb-6 text-soft">{t(codeLost ? "login.codeAgain" : "login.notMember.body")}</p>
      <FormFrame action={action} state={state}>
        <TextField
          name="code"
          label={t("login.code")}
          hint={t("login.code.hint")}
          error={errorOf("code")}
          defaultValue={state.values?.code}
          maxLength={40}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
        <SubmitButton label={t("login.join")} pendingLabel={t("login.joining")} className="w-full" />
      </FormFrame>
    </>
  );
}
