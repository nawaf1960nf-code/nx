"use client";

import { useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { api, apiMessage, fieldMessage, hardNavigate } from "@/lib/auth/client";
import { emailOnlySchema, fieldErrors, newPasswordSchema } from "@/lib/auth/schemas";
import { useT } from "@/lib/i18n/react";
import { AuthLink, AuthShell, FormNote } from "./auth-shell";
import { PasswordField } from "./password-field";
import { Turnstile, turnstileEnabled } from "./turnstile";

/** طلب رابط الاسترجاع. الرد واحد سواء كان الإيميل مسجلًا أم لا. */
export function ResetRequestForm() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = emailOnlySchema.safeParse({ email });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    if (turnstileEnabled && !token) return setFormError(t("auth.api.captcha"));
    setErrors({});
    setBusy(true);
    const res = await api("/api/auth/reset-request", { body: { email, turnstileToken: token ?? undefined } });
    setBusy(false);
    setToken(null);
    setRound((n) => n + 1);
    if (res.ok) return setSent(true);
    setErrors(res.fields);
    setFormError(apiMessage(t, res));
  };

  return (
    <AuthShell title={t("auth.reset.title")} intro={t("auth.reset.intro")} testId="reset-screen" footer={<AuthLink href="/login">{t("auth.login.title")}</AuthLink>}>
      {sent ? (
        <FormNote tone="info">{t("auth.reset.sent")}</FormNote>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="reset-form">
          <Input
            label={t("auth.field.email")}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldMessage(t, errors.email)}
          />
          <Turnstile onToken={setToken} resetKey={round} />
          {formError && <FormNote tone="danger">{formError}</FormNote>}
          <Button type="submit" size="lg" fullWidth loading={busy}>
            {t("auth.reset.submit")}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

/** كلمة سر جديدة. الصفحة محمية بالجلسة (proxy.ts)، والمسار يعيد الفحص. */
export function ResetUpdateForm() {
  const { t } = useT();
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = newPasswordSchema.safeParse({ password, passwordConfirm });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    const res = await api("/api/auth/update-password", { body: { password, passwordConfirm } });
    if (res.ok) {
      hardNavigate("/account?notice=password");
      return;
    }
    setBusy(false);
    setErrors(res.fields);
    setFormError(apiMessage(t, res));
  };

  return (
    <AuthShell title={t("auth.reset.update.title")} intro={t("auth.reset.update.intro")} testId="reset-update-screen" footer={<AuthLink href="/account">{t("account.title")}</AuthLink>}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <PasswordField label={t("auth.field.newPassword")} name="new-password" value={password} onChange={setPassword} autoComplete="new-password" hint={t("auth.field.password.hint")} error={fieldMessage(t, errors.password)} />
        <PasswordField label={t("auth.field.passwordConfirm")} name="confirm-password" value={passwordConfirm} onChange={setPasswordConfirm} autoComplete="new-password" error={fieldMessage(t, errors.passwordConfirm)} />
        {formError && <FormNote tone="danger">{formError}</FormNote>}
        <Button type="submit" size="lg" fullWidth loading={busy}>
          {t("auth.reset.update.submit")}
        </Button>
      </form>
    </AuthShell>
  );
}
