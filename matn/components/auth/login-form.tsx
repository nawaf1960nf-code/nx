"use client";

import { useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { api, apiMessage, fieldMessage, hardNavigate } from "@/lib/auth/client";
import { safeNextPath } from "@/lib/auth/redirects";
import { loginSchema, fieldErrors } from "@/lib/auth/schemas";
import { publicEnv } from "@/lib/env/public";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { AuthLink, AuthShell, FormNote } from "./auth-shell";
import { PasswordField } from "./password-field";
import { Turnstile, turnstileEnabled } from "./turnstile";
import { useQueryParam } from "./use-query";

const NOTICES: Record<string, { key: MessageKey; tone: "danger" | "success" | "info" }> = {
  link: { key: "auth.notice.link", tone: "danger" },
  oauth: { key: "auth.notice.oauth", tone: "danger" },
  password: { key: "auth.notice.passwordChanged", tone: "success" },
  confirmed: { key: "auth.notice.confirmed", tone: "success" },
  out: { key: "auth.notice.signedOut", tone: "info" },
  deleted: { key: "auth.notice.deleted", tone: "info" },
};

export function LoginForm() {
  const { t } = useT();
  const next = useQueryParam("next");
  const notice = useQueryParam("notice");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  // فحص الإنسان يظهر فقط عندما يطلبه السيرفر (محاولات فاشلة كثيرة على هذا الإيميل): AUD-05.
  const [needsHuman, setNeedsHuman] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    const res = await api("/api/auth/login", { body: { ...parsed.data, turnstileToken: needsHuman ? (token ?? undefined) : undefined } });
    if (res.ok) {
      // تحميل كامل: مزوّد الحساب يقرأ الجلسة الجديدة ويشغّل المزامنة (بيانات الضيف لا تنتقل إلا بسؤال صريح).
      hardNavigate(safeNextPath(next, "/account?welcome=1"));
      return;
    }
    setBusy(false);
    setToken(null);
    setRound((n) => n + 1);
    if (res.error === "captcha_required") {
      // كلمة السر تبقى في الخانة: يكمل الفحص ويضغط دخول مرة واحدة.
      setNeedsHuman(turnstileEnabled);
      setFormError(apiMessage(t, res));
      return;
    }
    setPassword("");
    setErrors(res.fields);
    setFormError(apiMessage(t, res));
  };

  const google = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    setFormError(null);
    try {
      const { getBrowserSupabase } = await import("@/lib/supabase/browser");
      const client = getBrowserSupabase();
      if (!client) throw new Error("not configured");
      const origin = publicEnv.siteUrl ?? window.location.origin;
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/auth/callback` } });
      if (error) throw error;
    } catch {
      setGoogleBusy(false);
      setFormError(t("auth.notice.oauth"));
    }
  };

  const shown = notice && NOTICES[notice];
  return (
    <AuthShell
      title={t("auth.login.title")}
      intro={t("auth.login.intro")}
      testId="login-screen"
      footer={
        <>
          <AuthLink href="/signup">{t("auth.login.toSignup")}</AuthLink>
          <AuthLink href="/reset">{t("auth.login.forgot")}</AuthLink>
          <AuthLink href="/">{t("auth.continueGuest")}</AuthLink>
        </>
      }
    >
      {shown && !formError && <FormNote tone={shown.tone}>{t(shown.key)}</FormNote>}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="login-form">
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
        <PasswordField label={t("auth.field.password")} name="password" value={password} onChange={setPassword} autoComplete="current-password" error={fieldMessage(t, errors.password)} />
        {needsHuman && <Turnstile onToken={setToken} resetKey={round} />}
        {formError && <FormNote tone="danger">{formError}</FormNote>}
        <Button type="submit" size="lg" fullWidth loading={busy}>
          {t("auth.login.submit")}
        </Button>
      </form>
      {publicEnv.googleEnabled && (
        <>
          <div className="flex items-center gap-3 text-sm text-subtle" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            {t("auth.or")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button variant="secondary" size="lg" fullWidth loading={googleBusy} onClick={google} data-testid="google-login">
            {t("auth.login.google")}
          </Button>
        </>
      )}
    </AuthShell>
  );
}
