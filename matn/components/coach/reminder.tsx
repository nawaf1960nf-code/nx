"use client";

import { BellRing, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ui";
import { getDb } from "@/lib/db";
import type { ISODate } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { detectCapability, readEnv, type Capability } from "@/lib/notifications/capability";
import { msUntilReminder, readReminder, reminderDue, type ReminderPrefs } from "@/lib/notifications/schedule";
import { useSettings } from "@/lib/session/settings";

const shownKey = (userId: string) => `coach:reminderShown:${userId}`;

const subscribeNoop = () => () => undefined;
let cachedCapability: Capability | null = null;
function clientCapability(): Capability | null {
  const next = detectCapability(readEnv());
  // useSyncExternalStore يحتاج مرجعًا ثابتًا ما دامت القيمة نفسها.
  if (!cachedCapability || JSON.stringify(cachedCapability) !== JSON.stringify(next)) cachedCapability = next;
  return cachedCapability;
}

/** قدرة الجهاز على التذكير (null على السيرفر وقبل التحميل). */
export function useCapability(): Capability | null {
  return useSyncExternalStore(subscribeNoop, clientCapability, () => null);
}

export function useReminderPrefs(): ReminderPrefs | undefined {
  const settings = useSettings();
  return settings === undefined ? undefined : readReminder(settings.extra);
}

function nowMinutes(): { min: number; sec: number } {
  const d = new Date();
  return { min: d.getHours() * 60 + d.getMinutes(), sec: d.getSeconds() };
}

/** إشعار نظام عبر عامل الخدمة (يعمل والتطبيق في الخلفية ما دام شغّالًا). يرجع false إذا تعذّر. */
export async function showSystemNotification(title: string, body: string): Promise<boolean> {
  try {
    if (!("serviceWorker" in navigator) || !("Notification" in window) || Notification.permission !== "granted") return false;
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;
    await registration.showNotification(title, { body, tag: "matn-workout-reminder", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: "/" } });
    return true;
  } catch {
    return false;
  }
}

/**
 * تذكير التمرين داخل التطبيق: يظهر مرة في اليوم داخل نافذة الوقت إذا ما تمرّن المستخدم بعد.
 * مع الإذن يرسل أيضًا إشعار نظام. لا شيء يظهر إذا التذكير مطفأ.
 */
export function ReminderBanner({ userId, today, plannedToday, trainedToday, dayName }: { userId: string; today: ISODate; plannedToday: boolean; trainedToday: boolean; dayName: string | null }) {
  const { t } = useT();
  const prefs = useReminderPrefs();
  const [visible, setVisible] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!prefs?.on) return;
    let cancelled = false;
    let timer: number | undefined;
    const check = async () => {
      const row = await getDb().meta.get(shownKey(userId));
      if (cancelled) return;
      const lastShown = typeof row?.value === "string" ? row.value : null;
      const { min, sec } = nowMinutes();
      const weekday = new Date().getDay();
      if (reminderDue({ prefs, today, weekday, nowMin: min, plannedToday, trainedToday, lastShown })) {
        await getDb().meta.put({ key: shownKey(userId), value: today });
        // بعد تسجيل «عُرض اليوم» لازم يظهر فعلًا حتى لو أُعيد تشغيل الأثر في الأثناء، وإلا ضاع تذكير اليوم.
        setVisible(true);
        if (prefs.system) void showSystemNotification(t("remind.banner.title"), dayName ? t("remind.banner.body", { name: dayName }) : t("remind.banner.bodyPlain"));
        return;
      }
      const wait = msUntilReminder(prefs, min, sec);
      if (wait !== null) timer = window.setTimeout(() => setTick((n) => n + 1), Math.min(wait + 500, 2_000_000_000));
    };
    void check();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [prefs, userId, today, plannedToday, trainedToday, dayName, t, tick]);

  if (!visible || trainedToday) return null;
  return (
    <div role="status" className="mb-3 flex items-center gap-3 rounded-xl bg-accent-soft p-3" data-testid="reminder-banner">
      <BellRing className="size-6 shrink-0 text-accent-ink" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{t("remind.banner.title")}</p>
        <p className="text-sm text-muted">{dayName ? t("remind.banner.body", { name: dayName }) : t("remind.banner.bodyPlain")}</p>
      </div>
      <IconButton label={t("remind.banner.dismiss")} icon={<X />} onClick={() => setVisible(false)} />
    </div>
  );
}
