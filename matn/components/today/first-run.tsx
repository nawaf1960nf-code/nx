"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ProgramChooser } from "@/components/onboarding/program-chooser";
import { PageHeader } from "@/components/shell/page-header";
import { isRouteReady } from "@/components/shell/nav";
import { ButtonLink, Skeleton, SkeletonGroup } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { ISODate } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { readProfile } from "@/lib/onboarding";
import { saveProfile, useOnboardingProfile, useOnboardingSkipFlag } from "@/lib/onboarding/store";

/**
 * أول تشغيل: لا برنامج نشط. الزائر الجديد (بلا إجابات) يذهب لأسئلة البداية؛
 * من تخطاها أو أكملها بلا برنامج يختار هنا برنامجه ومتى يبدأ. لا أرقام وهمية.
 */
export function FirstRun({ userId, today }: { userId: string; today: ISODate }) {
  const { t } = useT();
  const router = useRouter();
  const profile = useOnboardingProfile();
  const skipFlag = useOnboardingSkipFlag();
  const maybeNew = profile === null && skipFlag === false;

  useEffect(() => {
    if (!maybeNew) return;
    // قراءة مباشرة من القاعدة قبل التحويل: الصفحة قد ترجع للظهور بحالة قديمة (القراءة الحية تتأخر لحظة).
    let cancelled = false;
    void getRepo()
      .getSettings(userId)
      .then((settings) => {
        if (!cancelled && readProfile(settings.extra, settings.sex) === null) router.replace("/onboarding");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [maybeNew, userId, router]);

  if (profile === undefined || skipFlag === null || maybeNew) {
    return (
      <SkeletonGroup className="mx-auto flex max-w-2xl flex-col gap-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </SkeletonGroup>
    );
  }

  return (
    <div className="mx-auto max-w-2xl" data-testid="first-run">
      <PageHeader title={t("firstRun.title")}>
        <p className="mt-1 text-muted">{t("firstRun.body")}</p>
      </PageHeader>

      <ProgramChooser
        userId={userId}
        today={today}
        profile={profile}
        onDoctorCleared={profile ? () => saveProfile(userId, { ...profile, doctorCleared: true }) : undefined}
      />

      {isRouteReady("program") && (
        <div className="mt-2 sm:max-w-md">
          <ButtonLink href="/program" variant="ghost" size="md" fullWidth>
            {t("firstRun.viewProgram")}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
