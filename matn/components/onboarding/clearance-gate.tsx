"use client";

import { ShieldCheck, Stethoscope } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Surface, Toggle, useToast } from "@/components/ui";
import { useReasonText } from "@/components/workout/shared";
import { useT } from "@/lib/i18n/react";
import { clearanceOf, type OnboardingProfile } from "@/lib/onboarding";
import { useUnit } from "@/lib/session/settings";

export interface ClearanceGateProps {
  profile: OnboardingProfile;
  /** يحفظ تأكيد موافقة الطبيب. بدونه تُعرض الشاشة للقراءة مع رابط تعديل الإجابة. */
  onConfirm?: () => Promise<void>;
  /** «سأرجع لاحقًا» (في أسئلة البداية فقط). */
  onLater?: () => void;
}

/**
 * الحمل وما بعد الولادة: لا برنامج قبل موافقة الطبيب (قرار محرك السلامة).
 * لا تشخيص ولا نصيحة طبية: فقط توجيه عام للحركة الخفيفة وسؤال الطبيب.
 */
export function ClearanceGate({ profile, onConfirm, onLater }: ClearanceGateProps) {
  const { t } = useT();
  const toast = useToast();
  const reasonText = useReasonText(useUnit());
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const clearance = clearanceOf(profile);

  const confirm = async () => {
    if (!onConfirm || !confirmed || busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } catch {
      toast.show({ tone: "danger", message: t("onb.saveFailed") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-testid="clearance-gate" aria-labelledby="gate-title" className="flex flex-col gap-4">
      <Surface tone="accent" padding="lg" className="rounded-2xl">
        <Stethoscope className="size-8 text-accent-ink" aria-hidden="true" />
        <h2 id="gate-title" className="mt-3 font-display text-2xl font-extrabold">
          {t("onb.gate.title")}
        </h2>
        <p className="mt-2 font-medium" data-testid="gate-reason">
          {reasonText(clearance.reason)}
        </p>
        <p className="mt-2 text-muted">{t("onb.gate.body")}</p>
      </Surface>

      <Surface tone="flat" padding="md" className="rounded-2xl">
        <h3 className="font-display font-bold">{t("onb.gate.meanwhile")}</h3>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 ps-5">
          <li>{t("onb.gate.tip.walk")}</li>
          <li>{t("onb.gate.tip.ask")}</li>
          <li>{t("onb.gate.tip.stop")}</li>
        </ul>
      </Surface>

      {onConfirm ? (
        <>
          <Toggle label={t("onb.gate.confirm")} hint={t("onb.gate.confirm.hint")} checked={confirmed} onChange={setConfirmed} />
          {!confirmed && <p className="text-sm text-muted">{t("onb.gate.blocked")}</p>}
          <div className="flex flex-col gap-2 sm:max-w-md">
            <Button size="xl" fullWidth iconStart={<ShieldCheck />} disabled={!confirmed} loading={busy} onClick={confirm} data-testid="gate-continue">
              {t("onb.gate.continue")}
            </Button>
            {onLater && (
              <Button variant="ghost" size="lg" fullWidth onClick={onLater} data-testid="gate-later">
                {t("onb.gate.later")}
              </Button>
            )}
          </div>
        </>
      ) : (
        <Link href="/onboarding" className="inline-flex min-h-touch items-center self-start rounded-lg px-1 font-display font-bold underline underline-offset-4">
          {t("onb.gate.edit")}
        </Link>
      )}
    </section>
  );
}
