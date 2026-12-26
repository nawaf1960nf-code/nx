"use client";

/**
 * حفظ إجابات البداية وقراءتها. كل كتابة تمر عبر lib/db (IndexedDB ثم الصندوق الصادر).
 * لا يُحذف أي سجل هنا: إعادة الأسئلة تعدّل الإعدادات فقط.
 */
import { useMemo, useSyncExternalStore } from "react";
import { getRepo } from "@/lib/db";
import type { ISODate, Unit } from "@/lib/domain/types";
import type { Voice } from "@/lib/i18n/core";
import { SHELL_EXTRA_KEY, useSettings } from "@/lib/session/settings";
import { readProfile } from "./profile";
import { ONBOARDING_EXTRA_KEY, type OnboardingProfile } from "./types";

/** undefined أثناء التحميل، null إذا لم يبدأ المستخدم الأسئلة أبدًا. */
export function useOnboardingProfile(): OnboardingProfile | null | undefined {
  const settings = useSettings();
  return useMemo(() => (settings === undefined ? undefined : readProfile(settings.extra, settings.sex)), [settings]);
}

export interface SaveOptions {
  /** صيغة الخطاب الجديدة (عند اختيار الجنس والواجهة عربية). */
  voice?: Voice;
  unit?: Unit;
}

export async function saveProfile(userId: string, profile: OnboardingProfile, opts: SaveOptions = {}): Promise<void> {
  const repo = getRepo();
  const current = await repo.getSettings(userId);
  const extra: Record<string, unknown> = { ...(current.extra ?? {}), [ONBOARDING_EXTRA_KEY]: profile };
  if (opts.voice) extra[SHELL_EXTRA_KEY] = { ...((current.extra?.[SHELL_EXTRA_KEY] as object | undefined) ?? {}), voice: opts.voice };
  await repo.saveSettings(userId, {
    extra,
    ...(profile.sex ? { sex: profile.sex } : {}),
    ...(opts.unit ? { unit: opts.unit } : {}),
    ...(opts.voice ? { locale: opts.voice === "en" ? ("en" as const) : ("ar" as const) } : {}),
  });
}

/** وزن الجسم كأول قياس في سجل القياسات، مرة واحدة لكل يوم ووزن. */
export async function saveBodyWeight(userId: string, weightG: number, date: ISODate): Promise<void> {
  const repo = getRepo();
  const rows = await repo.listRecords("bodyMetrics", userId);
  if (rows.some((r) => r.deletedAt === null && r.date === date && r.weightG === weightG)) return;
  await repo.createRecord("bodyMetrics", userId, {
    date,
    measuredAt: new Date().toISOString(),
    weightG,
    measurementsMm: {},
    bodyFatPermille: null,
  });
}

/**
 * مرآة محلية: «لا تحوّلني لأسئلة البداية». يضبطها من تخطى الأسئلة، وتضبطها اختبارات المتصفح
 * التي تختبر شاشات أخرى. المرجع يبقى settings.extra.onboarding.
 */
export const ONBOARDING_SKIP_KEY = "matn-onboarding-skip";

function readSkip(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingSkipped(): void {
  try {
    window.localStorage.setItem(ONBOARDING_SKIP_KEY, "1");
  } catch {
    /* لا تخزين: الإعدادات تكفي */
  }
}

const noop = () => () => {};

/** null قبل الترطيب (لا نعرف بعد). */
export function useOnboardingSkipFlag(): boolean | null {
  return useSyncExternalStore<boolean | null>(noop, readSkip, () => null);
}
