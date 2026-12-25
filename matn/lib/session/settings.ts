"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback } from "react";
import { getRepo } from "@/lib/db";
import type { Sex, SyncMeta, Unit, UserSettings } from "@/lib/domain/types";
import { isVoice, type Voice } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { useUserId } from "./user";

/** مفتاح هذا الجزء داخل `settings.extra` (كل وكيل يكتب تحت مفتاحه). */
export const SHELL_EXTRA_KEY = "shell";

export interface ShellExtra {
  voice?: Voice;
}

export function shellExtra(settings: Pick<UserSettings, "extra"> | undefined): ShellExtra {
  const raw = settings?.extra?.[SHELL_EXTRA_KEY];
  if (!raw || typeof raw !== "object") return {};
  const voice = (raw as { voice?: unknown }).voice;
  return isVoice(voice) ? { voice } : {};
}

/** إعدادات المستخدم حيّة من القاعدة المحلية. undefined أثناء أول تحميل. */
export function useSettings(): UserSettings | undefined {
  const userId = useUserId();
  return useLiveQuery(() => getRepo().getSettings(userId), [userId], undefined);
}

type SettingsPatch = Partial<Omit<UserSettings, keyof SyncMeta>>;

export function useSaveSettings(): (patch: SettingsPatch) => Promise<void> {
  const userId = useUserId();
  return useCallback(
    async (patch: SettingsPatch) => {
      await getRepo().saveSettings(userId, patch);
    },
    [userId],
  );
}

/**
 * جنس المجسم: من الإعدادات إن اختاره المستخدم، وإلا من صيغة الخطاب
 * (المؤنث = مجسم امرأة) حتى لا يظهر مجسم الرجل لامرأة.
 */
export function useFigureSex(): Sex {
  const settings = useSettings();
  const { voice } = useT();
  return settings?.sex ?? (voice === "ar-f" ? "female" : "male");
}

export function useUnit(): Unit {
  return useSettings()?.unit ?? "kg";
}
