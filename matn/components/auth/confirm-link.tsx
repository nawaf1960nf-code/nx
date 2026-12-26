"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { api, apiMessage, hardNavigate } from "@/lib/auth/client";
import { useT } from "@/lib/i18n/react";
import { AuthLink, AuthShell, FormNote } from "./auth-shell";

type LinkType = "signup" | "email" | "recovery";
const TYPES: readonly string[] = ["signup", "email", "recovery"];

interface LinkParams {
  tokenHash: string;
  type: LinkType;
}

function readLink(): LinkParams | null {
  const q = new URLSearchParams(window.location.search);
  const tokenHash = q.get("token_hash") ?? "";
  const type = q.get("type") ?? "";
  if (!/^[A-Za-z0-9._~-]{1,512}$/.test(tokenHash) || !TYPES.includes(type)) return null;
  return { tokenHash, type: type as LinkType };
}

/**
 * فتح رابط البريد لا يفعل شيئًا وحده: المستخدم يقرأ ما سيحدث ثم يضغط. بهذا رابط يرسله شخص آخر
 * لا يُدخل هذا المتصفح في حسابه بضغطة واحدة، وفاحصات الروابط في البريد لا تستهلك الرمز.
 */
export function ConfirmLink() {
  const { t } = useT();
  const [link, setLink] = useState<LinkParams | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- قراءة عنوان الصفحة مرة بعد الترطيب (الصفحة ثابتة)
    setLink(readLink());
    // الرمز لا يبقى في شريط العنوان ولا في سجل التصفح.
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const run = async () => {
    if (!link || busy) return;
    setBusy(true);
    setError(null);
    const res = await api<{ next: string }>("/api/auth/confirm", { body: link });
    if (res.ok) return hardNavigate(res.data.next === "/reset/update" ? "/reset/update" : "/login?notice=confirmed");
    setBusy(false);
    setError(res.error === "link_invalid" || res.error === "validation" ? t("auth.link.invalid") : res.error === "link_other_browser" ? t("auth.link.otherBrowser") : apiMessage(t, res));
  };

  const recovery = link?.type === "recovery";
  return (
    <AuthShell
      title={t("auth.link.title")}
      intro={link ? t(recovery ? "auth.link.recovery.body" : "auth.link.confirm.body") : undefined}
      testId="confirm-link-screen"
      footer={
        <>
          <AuthLink href="/login">{t("auth.confirm.toLogin")}</AuthLink>
          {recovery && <AuthLink href="/reset">{t("auth.link.requestAgain")}</AuthLink>}
        </>
      }
    >
      {link === null && <FormNote tone="danger">{t("auth.link.invalid")}</FormNote>}
      {link && (
        <>
          <p className="text-sm text-muted">{t("auth.link.warning")}</p>
          {error && <FormNote tone="danger">{error}</FormNote>}
          <Button size="lg" fullWidth loading={busy} onClick={() => void run()} data-testid="confirm-link-continue">
            {t(recovery ? "auth.link.recovery.action" : "auth.link.confirm.action")}
          </Button>
        </>
      )}
    </AuthShell>
  );
}
