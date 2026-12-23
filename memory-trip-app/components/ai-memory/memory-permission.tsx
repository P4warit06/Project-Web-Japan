import Link from "next/link";
import { setMemoryPermissionAction } from "@/features/ai-memory/actions";
import type { MemoryPermission as Permission } from "@/features/ai-memory/types";
import type { TFunction } from "@/lib/i18n";
import { SaveSwitch } from "./save-switch";

/** On the page of one memory: may the chatbot use it? While the main switch is off the bot gets
 *  nothing, so there is no switch here that could look as if it did. */
export function MemoryPermission({ id, permission, t }: { id: string; permission: Permission; t: TFunction }) {
  return (
    <div className="mt-10 border-t border-rule pt-4">
      {permission.on ? (
        <SaveSwitch
          action={setMemoryPermissionAction}
          id={id}
          on={permission.allowed}
          label={t("ai.memory")}
          hint={t("ai.memoryHint")}
        />
      ) : (
        <p className="max-w-[36rem] text-[0.9375rem] text-soft">
          {t("ai.memoryOff")}{" "}
          <Link href="/settings#set-ai" className="inline-flex min-h-11 items-center text-accent underline underline-offset-2">
            {t("nav.settings")}
          </Link>
        </p>
      )}
    </div>
  );
}
