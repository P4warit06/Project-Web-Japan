// Stands in for "next/form" in the demo build: a form that only asks leads to its address, as in the app.
import type { ComponentProps, FormEvent } from "react";
import { navigate } from "../router";

type Props = Omit<ComponentProps<"form">, "action"> & { action: string };

export default function Form({ action, onSubmit, ...rest }: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    onSubmit?.(event as Parameters<NonNullable<typeof onSubmit>>[0]);
    event.preventDefault();
    const fields = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => typeof value === "string" && fields.append(name, value));
    navigate(`${action}?${fields}`);
  }
  return <form {...rest} onSubmit={submit} />;
}
