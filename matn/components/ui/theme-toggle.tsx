"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/react";
import { SegmentedControl } from "./segmented-control";
import {
  THEME_CHANGE_EVENT,
  applyTheme,
  readThemePreference,
  storeThemePreference,
  type ThemePreference,
} from "./theme";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, readThemePreference, () => "system");
}

/**
 * يُركَّب مرة واحدة في layout: يحدّث لون شريط المتصفح بعد التحميل،
 * ويتبع تغيّر مظهر النظام ما دام التفضيل «تلقائي»، ويزامن التبويبات المفتوحة.
 */
export function ThemeSync() {
  useEffect(() => {
    const sync = () => applyTheme(readThemePreference());
    sync();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return null;
}

export interface ThemeToggleProps {
  /** أيقونات فقط (للشريط الجانبي الضيق). النص يبقى لقارئ الشاشة. */
  compact?: boolean;
  className?: string;
}

/** تلقائي / فاتح / داكن. الاختيار يُحفظ على الجهاز. */
export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  const { t } = useT();
  const preference = useThemePreference();
  return (
    <SegmentedControl<ThemePreference>
      label={t("theme.label")}
      value={preference}
      onChange={storeThemePreference}
      className={className}
      options={[
        { value: "system", label: t("theme.system"), icon: <Monitor />, iconOnly: compact },
        { value: "light", label: t("theme.light"), icon: <Sun />, iconOnly: compact },
        { value: "dark", label: t("theme.dark"), icon: <Moon />, iconOnly: compact },
      ]}
    />
  );
}
