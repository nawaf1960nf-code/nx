"use client";

import Link from "next/link";
import { MailCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { ageStatus, todayInRiyadh } from "@/lib/auth/age";
import { api, apiMessage, fieldMessage } from "@/lib/auth/client";
import { fieldErrors, signupSchema } from "@/lib/auth/schemas";
import { useT } from "@/lib/i18n/react";
import { AuthLink, AuthShell, FormNote } from "./auth-shell";
import { PasswordField } from "./password-field";
import { Turnstile, turnstileEnabled } from "./turnstile";

function Check({ checked, onChange, error, children, name }: { checked: boolean; onChange: (v: boolean) => void; error?: string; children: React.ReactNode; name: string }) {
  return (
    <div>
      <label className="flex min-h-touch cursor-pointer items-start gap-3 py-2">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          className="mt-0.5 size-6 shrink-0 rounded-sm border-border-strong accent-accent"
        />
        <span className="text-sm text-fg">{children}</span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function SignupForm() {
  const { t } = useT();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [guardianAck, setGuardianAck] = useState(false);
  const [privacyAck, setPrivacyAck] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [signupOpen, setSignupOpen] = useState<boolean | null>(null);
  const [resent, setResent] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void api<{ signupOpen: boolean }>("/api/public/flags", { signal: controller.signal }).then((res) => {
      // تعذّر القراءة = نترك النموذج؛ السيرفر يرفض إن كان التسجيل مغلقًا.
      if (!controller.signal.aborted) setSignupOpen(res.ok ? res.data.signupOpen : true);
    });
    return () => controller.abort();
  }, []);

  // تاريخ اليوم يُقرأ عند لمس الخانة لا وقت الرسم: الصفحة مبنية مسبقًا، ولو قُرئ وقت البناء لتجمّد على يوم البناء.
  const [today, setToday] = useState<string | null>(null);
  const minor = birthDate !== "" && today !== null && ageStatus(birthDate, today) === "minor";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = signupSchema.safeParse({ fullName, email, phone, birthDate, password, passwordConfirm, guardianAck, privacyAck, turnstileToken: token ?? undefined });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    if (turnstileEnabled && !token) return setFormError(t("auth.api.captcha"));
    setErrors({});
    setBusy(true);
    const res = await api("/api/auth/signup", { body: { fullName, email, phone, birthDate, password, passwordConfirm, guardianAck, privacyAck, turnstileToken: token ?? undefined } });
    setBusy(false);
    // الرمز يُستخدم مرة واحدة: اطلب رمزًا جديدًا لأي محاولة تالية.
    setToken(null);
    setCaptchaRound((n) => n + 1);
    if (res.ok) {
      setPassword("");
      setPasswordConfirm("");
      setDone(true);
      return;
    }
    if (res.error === "signup_closed") setSignupOpen(false);
    setErrors(res.fields);
    setFormError(apiMessage(t, res));
  };

  const resend = async () => {
    if (busy) return;
    if (turnstileEnabled && !token) return setResent(t("auth.api.captcha"));
    setBusy(true);
    const res = await api("/api/auth/resend", { body: { email, turnstileToken: token ?? undefined } });
    setBusy(false);
    setToken(null);
    setCaptchaRound((n) => n + 1);
    setResent(res.ok ? t("auth.confirm.resent") : apiMessage(t, res));
  };

  if (signupOpen === false) {
    return (
      <AuthShell title={t("auth.signup.closed.title")} testId="signup-closed" footer={<AuthLink href="/login">{t("auth.signup.toLogin")}</AuthLink>}>
        <p className="text-muted">{t("auth.signup.closed.body")}</p>
        <AuthLink href="/">{t("auth.continueGuest")}</AuthLink>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell title={t("auth.confirm.title")} testId="signup-done" footer={<AuthLink href="/login">{t("auth.confirm.toLogin")}</AuthLink>}>
        <div className="flex gap-3 rounded-lg border border-border bg-surface p-4">
          <MailCheck className="mt-0.5 size-6 shrink-0 text-muted" aria-hidden="true" />
          <div className="flex flex-col gap-2">
            <p>{t("auth.confirm.body")}</p>
            <p className="text-sm text-muted">{t("auth.confirm.spam")}</p>
          </div>
        </div>
        <Turnstile onToken={setToken} resetKey={captchaRound} />
        {resent && <FormNote tone="info">{resent}</FormNote>}
        <Button variant="secondary" size="lg" fullWidth loading={busy} onClick={resend}>
          {t("auth.confirm.resend")}
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t("auth.signup.title")}
      intro={t("auth.signup.intro")}
      testId="signup-screen"
      footer={
        <>
          <AuthLink href="/login">{t("auth.signup.toLogin")}</AuthLink>
          <AuthLink href="/">{t("auth.continueGuest")}</AuthLink>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="signup-form">
        <Input label={t("auth.field.name")} name="name" autoComplete="name" maxLength={80} required value={fullName} onChange={(e) => setFullName(e.target.value)} error={fieldMessage(t, errors.fullName)} />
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
        <Input
          label={t("auth.field.phone")}
          name="tel"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={40}
          required
          placeholder="05XXXXXXXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          hint={t("auth.field.phone.hint")}
          error={fieldMessage(t, errors.phone)}
        />
        <Input
          label={t("auth.field.birth")}
          name="bday"
          type="date"
          dir="ltr"
          autoComplete="bday"
          required
          max={today ?? undefined}
          min="1900-01-01"
          value={birthDate}
          onFocus={() => setToday(todayInRiyadh())}
          onChange={(e) => {
            setToday(todayInRiyadh());
            setBirthDate(e.target.value);
          }}
          hint={t("auth.field.birth.hint")}
          error={fieldMessage(t, errors.birthDate)}
        />
        <PasswordField label={t("auth.field.password")} name="new-password" value={password} onChange={setPassword} autoComplete="new-password" hint={t("auth.field.password.hint")} error={fieldMessage(t, errors.password)} />
        <PasswordField label={t("auth.field.passwordConfirm")} name="confirm-password" value={passwordConfirm} onChange={setPasswordConfirm} autoComplete="new-password" error={fieldMessage(t, errors.passwordConfirm)} />
        {minor && (
          <Check name="guardian" checked={guardianAck} onChange={setGuardianAck} error={fieldMessage(t, errors.guardianAck)}>
            {t("auth.signup.guardian")}
          </Check>
        )}
        <Check name="privacy" checked={privacyAck} onChange={setPrivacyAck} error={fieldMessage(t, errors.privacyAck)}>
          {t("auth.signup.privacy")}{" "}
          <Link href="/privacy" target="_blank" className="font-medium underline underline-offset-4">
            {t("auth.signup.privacyLink")}
          </Link>
        </Check>
        <Turnstile onToken={setToken} resetKey={captchaRound} />
        {formError && <FormNote tone="danger">{formError}</FormNote>}
        <Button type="submit" size="lg" fullWidth loading={busy}>
          {t("auth.signup.submit")}
        </Button>
      </form>
    </AuthShell>
  );
}
