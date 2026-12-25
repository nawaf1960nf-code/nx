"use client";

import { useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { api, apiMessage, fieldMessage } from "@/lib/auth/client";
import { emailOnlySchema, fieldErrors } from "@/lib/auth/schemas";
import { useT } from "@/lib/i18n/react";
import { AuthLink, AuthShell, FormNote } from "./auth-shell";
import { Turnstile, turnstileEnabled } from "./turnstile";

export function ConfirmNotice() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNote(null);
    const parsed = emailOnlySchema.safeParse({ email });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    if (turnstileEnabled && !token) return setNote({ tone: "danger", text: t("auth.api.captcha") });
    setErrors({});
    setBusy(true);
    const res = await api("/api/auth/resend", { body: { email, turnstileToken: token ?? undefined } });
    setBusy(false);
    setToken(null);
    setRound((n) => n + 1);
    setNote(res.ok ? { tone: "info", text: t("auth.confirm.resent") } : { tone: "danger", text: apiMessage(t, res) });
  };

  return (
    <AuthShell title={t("auth.confirm.title")} intro={t("auth.confirm.spam")} testId="confirm-screen" footer={<AuthLink href="/login">{t("auth.confirm.toLogin")}</AuthLink>}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("auth.field.email")}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldMessage(t, errors.email)}
        />
        <Turnstile onToken={setToken} resetKey={round} />
        {note && <FormNote tone={note.tone}>{note.text}</FormNote>}
        <Button type="submit" variant="secondary" size="lg" fullWidth loading={busy}>
          {t("auth.confirm.resend")}
        </Button>
      </form>
    </AuthShell>
  );
}
