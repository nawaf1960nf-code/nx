"use client";

import { useState } from "react";
import { Button, ButtonLink, Dialog, useToast } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { useAccount } from "@/lib/session/account";
import type { GuestChoice } from "@/lib/session/account-sync";

/**
 * نوافذ تخص الحساب وتظهر فوق أي صفحة:
 * 1. سؤال بيانات الضيف (AUD-01): بعد الدخول، إذا على الجهاز بيانات بلا حساب، لا شيء يُنقل ولا يُرفع قبل اختيار صريح.
 * 2. تنبيه عبارة السر: سجلات خاصة لم تُرفع لأن عبارة السر غير مضبوطة أو غير مُدخلة على هذا الجهاز.
 */
export default function AccountDialogs() {
  return (
    <>
      <GuestDataDialog />
      <VaultPrompt />
    </>
  );
}

function GuestDataDialog() {
  const { t } = useT();
  const toast = useToast();
  const account = useAccount();
  const [busy, setBusy] = useState<GuestChoice | null>(null);
  const open = account.status === "user" && account.guestPending > 0;

  const choose = async (choice: GuestChoice) => {
    if (busy) return;
    setBusy(choice);
    try {
      const moved = await account.resolveGuest(choice);
      toast.show({ message: choice === "move" ? t("account.guest.moved", { n: moved }) : t("account.guest.kept"), tone: "success" });
    } catch {
      toast.show({ message: t("account.guest.failed"), tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={open}
      // قرار لازم: لا إغلاق بالخلفية ولا بـ Esc. ما دام معلّقًا لا يُنقل ولا يُرفع شيء.
      onClose={() => {}}
      title={t("account.guest.title")}
      description={t("account.guest.body", { n: account.guestPending })}
      actions={
        <>
          <Button variant="secondary" className="py-2 leading-snug sm:flex-1" loading={busy === "keep"} disabled={busy === "move"} onClick={() => void choose("keep")} data-testid="guest-keep">
            {t("account.guest.keep")}
          </Button>
          <Button className="py-2 leading-snug sm:flex-1" loading={busy === "move"} disabled={busy === "keep"} onClick={() => void choose("move")} data-testid="guest-move">
            {t("account.guest.move")}
          </Button>
        </>
      }
    >
      <div data-testid="guest-data-dialog" className="flex flex-col gap-3">
        <p>
          {t("account.guest.account")} <bdi className="break-all font-medium">{account.email ?? ""}</bdi>
        </p>
        <p className="text-sm text-muted">{t("account.guest.moveHint")}</p>
        <p className="text-sm text-muted">{t("account.guest.keepHint")}</p>
      </div>
    </Dialog>
  );
}

const VAULT_PROMPT: Record<"none" | "locked", { title: MessageKey; body: MessageKey; action: MessageKey }> = {
  none: { title: "account.vault.prompt.none.title", body: "account.vault.prompt.none.body", action: "account.vault.prompt.none.action" },
  locked: { title: "account.vault.prompt.locked.title", body: "account.vault.prompt.locked.body", action: "account.vault.prompt.locked.action" },
};

function VaultPrompt() {
  const { t } = useT();
  const account = useAccount();
  const [dismissed, setDismissed] = useState(false);
  const { status, held } = account.vault;
  const needs = status === "none" || status === "locked";
  // على صفحة الحساب القسم نفسه ظاهر؛ لا نغطيه بنافذة.
  const onAccountPage = typeof window !== "undefined" && window.location.pathname.startsWith("/account");
  const open = account.status === "user" && account.guestPending === 0 && needs && held > 0 && !dismissed && !onAccountPage;
  const text = VAULT_PROMPT[status === "locked" ? "locked" : "none"];

  return (
    <Dialog
      open={open}
      onClose={() => setDismissed(true)}
      title={t(text.title)}
      description={t(text.body, { n: held })}
      actions={
        <>
          <Button variant="secondary" size="lg" onClick={() => setDismissed(true)}>
            {t("account.vault.prompt.later")}
          </Button>
          <ButtonLink href="/account#vault" size="lg" onClick={() => setDismissed(true)} data-testid="vault-prompt-open">
            {t(text.action)}
          </ButtonLink>
        </>
      }
    >
      <p className="text-sm text-muted" data-testid="vault-prompt">
        {t("account.vault.prompt.safe")}
      </p>
    </Dialog>
  );
}
