"use client";

import { Shuffle } from "lucide-react";
import { useState } from "react";
import { ProgramChooser } from "@/components/onboarding/program-chooser";
import { Button, Sheet, useToast } from "@/components/ui";
import type { ISODate } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { saveProfile, useOnboardingProfile } from "@/lib/onboarding/store";

/** تغيير البرنامج من صفحة البرنامج: نفس قائمة الاختيار. البرنامج السابق يتوقف ولا يُحذف شيء. */
export function ProgramSwitcher({ userId, today, currentProgramId }: { userId: string; today: ISODate; currentProgramId?: string }) {
  const { t } = useT();
  const toast = useToast();
  const profile = useOnboardingProfile();
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-8 border-t border-border pt-6" aria-labelledby="switch-title" data-testid="program-switcher">
      <h2 id="switch-title" className="font-display text-lg font-bold">
        {t("program.switch.title")}
      </h2>
      <p className="mt-0.5 text-sm text-muted">{t("program.switch.body")}</p>
      <Button variant="secondary" size="lg" className="mt-3" iconStart={<Shuffle />} onClick={() => setOpen(true)} data-testid="open-switcher">
        {t("program.switch.action")}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("program.switch.title")} description={t("program.switch.body")}>
        {open && profile !== undefined && (
          <ProgramChooser
            userId={userId}
            today={today}
            profile={profile}
            currentProgramId={currentProgramId}
            onDoctorCleared={profile ? () => saveProfile(userId, { ...profile, doctorCleared: true }) : undefined}
            onStarted={() => {
              setOpen(false);
              toast.show({ tone: "success", message: t("program.switch.done") });
            }}
          />
        )}
      </Sheet>
    </section>
  );
}
