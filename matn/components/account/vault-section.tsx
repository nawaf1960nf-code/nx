"use client";

import { useState, type FormEvent } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { Button, Dialog, useToast } from "@/components/ui";
import { VaultError } from "@/lib/crypto/vault-client";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/crypto/vault";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { useAccount } from "@/lib/session/account";

const ERRORS: Record<VaultError["code"], MessageKey> = {
  too_short: "account.vault.error.short",
  exists: "account.vault.error.exists",
  missing: "account.vault.error.missing",
  wrong_passphrase: "account.vault.error.wrong",
  network: "account.vault.error.network",
};

type Mode = "setup" | "unlock" | "change" | "reset";

/**
 * تشفير البيانات الخاصة (سجل الدورة وقياسات الجسم) بعبارة سر لا تغادر الجهاز.
 * النص هنا صريح عمدًا: نسيان العبارة = لا استرجاع من السيرفر.
 */
export function VaultSection() {
  const { t } = useT();
  const toast = useToast();
  const account = useAccount();
  const { status, held } = account.vault;
  const client = account.vaultClient;
  const [mode, setMode] = useState<Mode | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const active: Mode | null = mode ?? (status === "none" ? "setup" : status === "locked" ? "unlock" : null);
  const clear = () => {
    setCurrent("");
    setNext("");
    setRepeat("");
    setError(null);
  };

  const run = async (action: Mode) => {
    if (!client || busy) return;
    setError(null);
    if (action !== "unlock") {
      if (next.normalize("NFKC").length < MIN_PASSPHRASE_LENGTH) return setError(t("account.vault.error.short", { n: MIN_PASSPHRASE_LENGTH }));
      if (next !== repeat) return setError(t("account.vault.error.mismatch"));
    }
    setBusy(true);
    try {
      if (action === "setup") await client.setup(next);
      else if (action === "unlock") await client.unlock(current);
      else if (action === "change") await client.changePassphrase(current, next);
      else await client.resetWithNewPassphrase(next);
      await account.vaultChanged();
      clear();
      setMode(null);
      toast.show({ message: t(action === "unlock" ? "account.vault.unlocked" : action === "change" ? "account.vault.changed" : "account.vault.ready"), tone: "success" });
    } catch (err) {
      setError(t(err instanceof VaultError ? ERRORS[err.code] : "account.vault.error.network", { n: MIN_PASSPHRASE_LENGTH }));
      // قد تكون الحالة تغيّرت من جهاز آخر (مثلاً ضُبطت العبارة هناك).
      if (err instanceof VaultError && (err.code === "exists" || err.code === "missing")) {
        await client.refresh().catch(() => undefined);
        await account.vaultChanged();
        setMode(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!active) return;
    if (active === "reset") return setConfirmReset(true);
    void run(active);
  };

  return (
    <section id="vault" aria-labelledby="vault-title" className="scroll-mt-24 border-t border-border py-6" data-section="vault" data-vault-status={status}>
      <h2 id="vault-title" className="font-display text-lg font-bold">
        {t("account.vault.title")}
      </h2>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-muted">{t("account.vault.what")}</p>
        <p className="font-medium" data-testid="vault-status">
          {t(`account.vault.status.${status}` as MessageKey)}
        </p>
        {held > 0 && status !== "unlocked" && <p className="text-sm text-muted">{t("account.vault.held", { n: held })}</p>}
        {(active === "setup" || active === "reset") && (
          <p role="note" className="rounded-xl border border-border bg-raised p-3 text-sm">
            {t("account.vault.warning")}
          </p>
        )}
        {active === "reset" && <p className="text-sm font-medium text-danger">{t("account.vault.reset.body")}</p>}

        {active && client && (
          <form onSubmit={submit} noValidate className="flex flex-col gap-3" data-testid={`vault-form-${active}`}>
            {(active === "unlock" || active === "change") && (
              <PasswordField label={t("account.vault.field.current")} name="vault-current" value={current} onChange={setCurrent} autoComplete="current-password" />
            )}
            {active !== "unlock" && (
              <>
                <PasswordField
                  label={t("account.vault.field.new")}
                  name="vault-new"
                  value={next}
                  onChange={setNext}
                  autoComplete="new-password"
                  hint={t("account.vault.field.hint", { n: MIN_PASSPHRASE_LENGTH })}
                />
                <PasswordField label={t("account.vault.field.repeat")} name="vault-repeat" value={repeat} onChange={setRepeat} autoComplete="new-password" />
              </>
            )}
            {error && (
              <p role="alert" className="font-medium text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" loading={busy} data-testid="vault-submit">
                {t(`account.vault.action.${active}` as MessageKey)}
              </Button>
              {mode !== null && (
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={busy}
                  onClick={() => {
                    clear();
                    setMode(null);
                  }}
                >
                  {t("account.vault.cancel")}
                </Button>
              )}
            </div>
          </form>
        )}

        {client && status === "unlocked" && mode === null && (
          <Button variant="secondary" size="lg" className="self-start" onClick={() => setMode("change")} data-testid="vault-change">
            {t("account.vault.action.openChange")}
          </Button>
        )}
        {client && status === "locked" && mode === null && (
          <Button variant="ghost" size="lg" className="self-start" onClick={() => { clear(); setMode("reset"); }} data-testid="vault-forgot">
            {t("account.vault.action.forgot")}
          </Button>
        )}
        {status === "unknown" && <p className="text-sm text-muted">{t("account.vault.offline")}</p>}
      </div>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        alert
        title={t("account.vault.reset.title")}
        description={t("account.vault.reset.body")}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setConfirmReset(false)}>
              {t("account.vault.cancel")}
            </Button>
            <Button
              variant="danger"
              size="lg"
              onClick={() => {
                setConfirmReset(false);
                void run("reset");
              }}
              data-testid="vault-reset-confirm"
            >
              {t("account.vault.reset.confirm")}
            </Button>
          </>
        }
      />
    </section>
  );
}
