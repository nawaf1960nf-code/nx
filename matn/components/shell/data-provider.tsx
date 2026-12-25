"use client";

import { useEffect, type ReactNode } from "react";
import { cacheForOffline } from "@/components/pwa/register-sw";
import { getRepo, requestPersistentStorage, runStartupMaintenance } from "@/lib/db";
import { useT } from "@/lib/i18n/react";
import { useAccount } from "@/lib/session/account";
import { SHELL_EXTRA_KEY, shellExtra } from "@/lib/session/settings";
import { UserIdContext } from "@/lib/session/user";

/**
 * يجهّز القاعدة المحلية مرة عند فتح التطبيق (صيانة + طلب تخزين دائم)، ويعرّف المستخدم الحالي.
 * الهوية تأتي من `AccountProvider` (ضيف إذا لا حساب أو الحسابات غير مفعّلة).
 */
export function DataProvider({ children }: { children: ReactNode }) {
  // ضيف، أو معرّف الحساب بعد الدخول (lib/session/account.tsx ينقل بيانات الضيف ويشغّل المزامنة قبل التبديل).
  const { userId } = useAccount();
  const { voice, setVoice } = useT();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const repo = getRepo();
        await runStartupMaintenance(repo, userId);
        void requestPersistentStorage();
        const settings = await repo.getSettings(userId);
        if (cancelled) return;
        // القاعدة هي المرجع والـ localStorage مرآة سريعة لأول رسم: لو اختلفا (مسح التخزين) نصحح المرآة.
        const stored = shellExtra(settings).voice;
        if (stored && stored !== voice) setVoice(stored);
        const sex = settings.sex ?? ((stored ?? voice) === "ar-f" ? "female" : "male");
        cacheForOffline([`/models/body-${sex}.glb`]);
      } catch {
        // IndexedDB محجوب (تصفح خاص قديم): الصفحات تعمل للقراءة، والكتابة تفشل برسالة في مكانها.
      }
    })();
    return () => {
      cancelled = true;
    };
    // مرة واحدة لكل مستخدم؛ تغيير الصيغة من الإعدادات يُكتب في القاعدة من هناك.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  return <UserIdContext.Provider value={userId}>{children}</UserIdContext.Provider>;
}

export { SHELL_EXTRA_KEY };
