"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, CircleCheck, Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import { AccountSettings } from "@/components/account/account-settings";
import { OfflineLibrary } from "@/components/pwa/offline-library";
import { Button, SegmentedControl, ThemeToggle, buttonClasses, useToast } from "@/components/ui";
import type { Sex, Unit } from "@/lib/domain/types";
import type { Voice } from "@/lib/i18n";
import { accountsConfigured } from "@/lib/env/public";
import { useT } from "@/lib/i18n/react";
import { SHELL_EXTRA_KEY, useFigureSex, useSaveSettings, useSettings } from "@/lib/session/settings";
import { openInstallGuide, useInstallState } from "./install-guide";
import { PageHeader } from "./page-header";
import { SyncIndicator } from "./sync-indicator";

function Section({ title, hint, children, id }: { title: string; hint?: string; children: ReactNode; id: string }) {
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

export function SettingsScreen() {
  const { t, voice, setVoice, dir } = useT();
  const toast = useToast();
  const settings = useSettings();
  const save = useSaveSettings();
  const sex = useFigureSex();
  const install = useInstallState();
  const Chevron = dir === "rtl" ? ChevronLeft : ChevronRight;

  const persist = async (patch: Parameters<typeof save>[0]) => {
    try {
      await save(patch);
    } catch {
      toast.show({ message: t("settings.saveFailed"), tone: "danger" });
    }
  };

  const changeVoice = (next: Voice) => {
    setVoice(next); // المرآة السريعة (localStorage) لأول رسم؛ القاعدة هي المرجع.
    void persist({ locale: next === "en" ? "en" : "ar", extra: { ...(settings?.extra ?? {}), [SHELL_EXTRA_KEY]: { voice: next } } });
  };

  return (
    <div className="max-w-2xl" data-testid="settings-screen">
      <PageHeader title={t("settings.title")} />

      <Section id="voice" title={t("settings.voice")} hint={t("settings.voice.hint")}>
        <SegmentedControl<Voice>
          label={t("settings.voice")}
          value={voice}
          onChange={changeVoice}
          options={[
            { value: "ar-m", label: t("voice.ar-m") },
            { value: "ar-f", label: t("voice.ar-f") },
            { value: "en", label: t("voice.en") },
          ]}
        />
      </Section>

      <Section id="onboarding" title={t("settings.onboarding")} hint={t("settings.onboarding.hint")}>
        <Link href="/onboarding" data-testid="rerun-onboarding" className={buttonClasses({ variant: "secondary", size: "lg" })}>
          {t("settings.onboarding.action")}
        </Link>
      </Section>

      <Section id="figure" title={t("settings.figure")} hint={t("settings.figure.hint")}>
        <SegmentedControl<Sex>
          label={t("settings.figure")}
          value={sex}
          onChange={(next) => void persist({ sex: next })}
          className="max-w-xs"
          options={[
            { value: "male", label: t("settings.figure.male") },
            { value: "female", label: t("settings.figure.female") },
          ]}
        />
      </Section>

      <Section id="units" title={t("settings.units")} hint={t("settings.units.hint")}>
        <SegmentedControl<Unit>
          label={t("settings.units")}
          value={settings?.unit ?? null}
          onChange={(next) => void persist({ unit: next })}
          className="max-w-xs"
          options={[
            { value: "kg", label: t("settings.units.kg") },
            { value: "lb", label: t("settings.units.lb") },
          ]}
        />
      </Section>

      <Section id="appearance" title={t("settings.appearance")}>
        <ThemeToggle className="max-w-sm" />
      </Section>

      <Section id="account" title={t("account.settings.title")}>
        <AccountSettings />
      </Section>

      <Section id="coach" title={t("settings.coach")} hint={t("settings.coach.hint")}>
        <div className="flex flex-wrap gap-2">
          <Link href="/coach/modes" className={buttonClasses({ variant: "secondary", size: "md" })} data-testid="settings-modes">
            {t("modes.title")}
          </Link>
          <Link href="/coach/level" className={buttonClasses({ variant: "secondary", size: "md" })} data-testid="settings-level">
            {t("level.title")}
          </Link>
          <Link href="/nutrition" className={buttonClasses({ variant: "secondary", size: "md" })}>
            {t("nutrition.title")}
          </Link>
          <Link href="/calendar" className={buttonClasses({ variant: "secondary", size: "md" })}>
            {t("calendar.title")}
          </Link>
          <Link href="/run" className={buttonClasses({ variant: "secondary", size: "md" })} data-testid="settings-run">
            {t("run.nav")}
          </Link>
        </div>
      </Section>

      <Section id="data" title={t("dataio.title")}>
        <Link href="/settings/data" className={buttonClasses({ variant: "secondary", size: "lg" })} data-testid="settings-data">
          {t("dataio.settings.link")}
        </Link>
      </Section>

      {/* الشريك والمدرب يحتاجان حسابات: بلا حسابات في هذا النشر لا يُرسم القسم أصلًا. */}
      {accountsConfigured && (
        <Section id="people" title={t("partner.settings.title")} hint={t("partner.settings.hint")}>
          <div className="flex flex-wrap gap-2">
            <Link href="/partner" className={buttonClasses({ variant: "secondary", size: "md" })} data-testid="settings-partner">
              {t("partner.nav")}
            </Link>
            <Link href="/trainer/mine" className={buttonClasses({ variant: "secondary", size: "md" })} data-testid="settings-my-trainer">
              {t("trainer.mine.title")}
            </Link>
            <Link href="/trainer" className={buttonClasses({ variant: "secondary", size: "md" })} data-testid="settings-trainer">
              {t("trainer.nav")}
            </Link>
          </div>
        </Section>
      )}

      <Section id="sync" title={t("settings.sync")}>
        <SyncIndicator />
      </Section>

      <Section id="offline" title={t("settings.offline")}>
        <OfflineLibrary />
      </Section>

      <Section id="install" title={t("settings.install")}>
        {install.installed ? (
          <p className="flex items-center gap-2 font-medium text-success">
            <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
            {t("install.installed")}
          </p>
        ) : (
          <Button variant="secondary" size="lg" iconStart={<Smartphone />} onClick={openInstallGuide} data-testid="open-install-guide">
            {t("settings.install.open")}
          </Button>
        )}
      </Section>

      <Section id="about" title={t("settings.about")}>
        <p className="text-muted">{t("settings.about.body")}</p>
        <Link
          href="/credits"
          className="mt-3 flex min-h-touch-lg items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-4 font-display font-bold transition-ui hover:bg-sunken"
        >
          {t("settings.about.credits")}
          <Chevron className="size-5 text-subtle" aria-hidden="true" />
        </Link>
      </Section>
    </div>
  );
}
