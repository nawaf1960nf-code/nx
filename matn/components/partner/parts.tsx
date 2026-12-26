"use client";

import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Toggle } from "@/components/ui";
import type { ApiFail } from "@/lib/auth/client";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import type { Unit } from "@/lib/domain/types";
import { formatWeight, UNIT_LABEL } from "@/lib/units";
import { useNow } from "@/lib/workout/hooks";
import { useClientValue } from "./use-remote";
import { formatInviteCode, hoursLeft, inviteLink, SHARE_KEYS, type ShareFlags, type ShareKey } from "@/lib/partner";

export function Section({ id, title, hint, children }: { id: string; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="border-t border-border py-6 first:border-t-0 first:pt-0" data-section={id}>
      <h2 id={`${id}-title`} className="font-display text-lg font-bold">
        {title}
      </h2>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const SHARE_LABEL: Record<ShareKey, MessageKey> = { today: "partner.share.today", streak: "partner.share.streak", summary: "partner.share.summary", prs: "partner.share.prs" };
const SHARE_HINT: Record<ShareKey, MessageKey> = { today: "partner.share.today.hint", streak: "partner.share.streak.hint", summary: "partner.share.summary.hint", prs: "partner.share.prs.hint" };

/** القائمة الثابتة لما يمكن مشاركته. لا خيار خارجها. */
export function ShareToggles({ value, onChange, disabled, testId }: { value: ShareFlags; onChange: (next: ShareFlags) => void; disabled?: boolean; testId: string }) {
  const { t } = useT();
  return (
    <div className="flex flex-col divide-y divide-border rounded-xl border border-border-strong px-4" data-testid={testId}>
      {SHARE_KEYS.map((k) => (
        <div key={k} data-share={k} data-on={value[k]}>
          <Toggle label={t(SHARE_LABEL[k])} hint={t(SHARE_HINT[k])} checked={value[k]} disabled={disabled} onChange={(on) => onChange({ ...value, [k]: on })} />
        </div>
      ))}
    </div>
  );
}

export function sharedList(t: (key: MessageKey) => string, flags: ShareFlags): string {
  const on = SHARE_KEYS.filter((k) => flags[k]).map((k) => t(SHARE_LABEL[k]));
  return on.length > 0 ? on.join("، ") : t("partner.share.none");
}

function CopyButton({ text, label, testId }: { text: string; label: string; testId: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  // النسخ يحتاج Clipboard API في سياق آمن؛ بدونه الزر لا يظهر والرمز يبقى ظاهرًا للنسخ اليدوي.
  const supported = useClientValue(() => typeof navigator.clipboard?.writeText === "function", false);
  if (!supported) return null;
  return (
    <Button
      variant="secondary"
      size="md"
      iconStart={copied ? <Check /> : <Copy />}
      data-testid={testId}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2500);
          },
          () => setCopied(false),
        );
      }}
    >
      {copied ? t("partner.copy.done") : label}
    </Button>
  );
}

/** رمز الدعوة يظهر مرة واحدة فقط بعد إنشائه (القاعدة تحفظ بصمته لا نصه). */
export function InviteCodeCard({ code, expiresAt, path, onDismiss }: { code: string; expiresAt: string; path: "/partner" | "/trainer/mine"; onDismiss: () => void }) {
  const { t } = useT();
  const origin = useClientValue(() => window.location.origin, "");
  const now = useNow(false);
  const hours = hoursLeft(expiresAt, now);
  return (
    <div className="rounded-xl border border-border-strong bg-sunken p-4" data-testid="invite-code-card">
      <p className="text-sm text-muted">{t("partner.code.title")}</p>
      <bdi dir="ltr" translate="no" className="mt-1 block select-all break-all font-display text-3xl font-extrabold tracking-wider" data-testid="invite-code" data-code={code}>
        {formatInviteCode(code)}
      </bdi>
      <p className="mt-2 text-sm text-muted">{t("partner.code.rules", { hours })}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <CopyButton text={formatInviteCode(code)} label={t("partner.copy.code")} testId="invite-copy-code" />
        {origin && <CopyButton text={inviteLink(origin, path, code)} label={t("partner.copy.link")} testId="invite-copy-link" />}
        <Button variant="ghost" size="md" onClick={onDismiss} data-testid="invite-code-dismiss">
          {t("partner.code.dismiss")}
        </Button>
      </div>
    </div>
  );
}

const STATUS_KEY: Record<string, MessageKey> = {
  invalid: "partner.error.invalid",
  throttled: "partner.error.throttled",
  already_linked: "partner.error.already_linked",
  too_many_links: "partner.error.too_many_links",
  too_many_invites: "partner.error.too_many_invites",
  too_many: "partner.error.too_many",
  not_trainer: "partner.error.server",
  invalid_name: "partner.error.invalid_name",
};
const FAIL_KEY: Record<string, MessageKey> = {
  rate_limited: "partner.error.throttled",
  not_found: "partner.error.not_found",
  unauthenticated: "partner.error.unauthenticated",
  network: "partner.error.network",
  validation: "partner.error.validation",
};

/** رسالة لحالة أرجعتها دالة القاعدة (status غير ok) أو لفشل الطلب نفسه. */
export function statusMessage(t: (key: MessageKey) => string, status: string | undefined): string {
  return t((status && STATUS_KEY[status]) || "partner.error.server");
}
export function failMessage(t: (key: MessageKey) => string, fail: ApiFail): string {
  return t(FAIL_KEY[fail.error] ?? "partner.error.server");
}

export function LoadError({ fail, onRetry }: { fail: ApiFail; onRetry: () => void }) {
  const { t } = useT();
  return (
    <div role="alert" className="rounded-xl border border-border-strong p-4" data-testid="remote-error" data-error={fail.error}>
      <p>{failMessage(t, fail)}</p>
      <Button variant="secondary" size="md" className="mt-3" onClick={onRetry}>
        {t("action.retry")}
      </Button>
    </div>
  );
}

/** وزن بوحدة المستخدم: الرقم معزول اتجاهيًا والوحدة بلغة الواجهة. */
export function Weight({ grams, unit }: { grams: number; unit: Unit }) {
  const { locale } = useT();
  return (
    <>
      <bdi dir="ltr" className="tabular-nums">{formatWeight(grams, unit)}</bdi> {UNIT_LABEL[unit][locale]}
    </>
  );
}
