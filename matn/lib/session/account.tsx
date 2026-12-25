"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "@/lib/env/zod-csp";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { publicEnv } from "@/lib/env/public";
import type { AccountSync } from "./account-sync";

/**
 * حالة الحساب في المتصفح. للعرض وتشغيل المزامنة فقط: كل قرار صلاحية يُتخذ في السيرفر والقاعدة.
 * إذا الحسابات غير مفعّلة في هذا النشر فلا تُحمَّل مكتبة سوبابيس أصلًا والكل ضيف.
 */

export type AccountStatus = "disabled" | "loading" | "guest" | "user";

export interface AccountState {
  /** هل الحسابات مفعّلة في هذا النشر؟ */
  configured: boolean;
  status: AccountStatus;
  /** معرّف الحساب، أو معرّف الضيف. */
  userId: string;
  email: string | null;
  /** عدد سجلات الضيف التي انتقلت للحساب في آخر دخول على هذا الجهاز (لإشعار واحد). */
  moved: number;
  clearMoved: () => void;
  /** يوقف المزامنة ويعيد الواجهة لوضع الضيف (يُستدعى بعد نجاح /api/auth/logout). */
  markSignedOut: () => Promise<void>;
}

const DEFAULT: AccountState = {
  configured: publicEnv.accountsConfigured,
  status: publicEnv.accountsConfigured ? "loading" : "disabled",
  userId: GUEST_USER_ID,
  email: null,
  moved: 0,
  clearMoved: () => {},
  markSignedOut: async () => {},
};

const AccountContext = createContext<AccountState>(DEFAULT);

export function useAccount(): AccountState {
  return useContext(AccountContext);
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{ status: AccountStatus; userId: string; email: string | null }>({
    status: DEFAULT.status,
    userId: GUEST_USER_ID,
    email: null,
  });
  const [moved, setMoved] = useState(0);
  const syncRef = useRef<AccountSync | null>(null);

  useEffect(() => {
    if (!publicEnv.accountsConfigured) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    (async () => {
      // تحميل عند الحاجة فقط: نشر بلا حسابات لا ينزّل هذه الحزم.
      const [{ getBrowserSupabase }, { AccountSync: AccountSyncClass }, { getDb, getRepo }, { SupabaseTransport }] = await Promise.all([
        import("@/lib/supabase/browser"),
        import("./account-sync"),
        import("@/lib/db"),
        import("@/lib/sync/supabase-transport"),
      ]);
      const client = getBrowserSupabase();
      if (!client || cancelled) return;
      const sync = new AccountSyncClass({
        db: getDb(),
        reownGuestData: (id) => getRepo().reownGuestData(id),
        createTransport: () => new SupabaseTransport(client),
      });
      syncRef.current = sync;

      const apply = async (user: { id: string; email?: string | null } | null) => {
        if (cancelled) return;
        if (!user) {
          await sync.signOut();
          if (!cancelled) setSession({ status: "guest", userId: GUEST_USER_ID, email: null });
          return;
        }
        try {
          // النقل أولًا ثم تبديل الهوية: الواجهة لا ترى لحظة «حساب فارغ».
          const result = await sync.signIn(user.id);
          if (cancelled) return;
          if (result.moved > 0) setMoved(result.moved);
          setSession({ status: "user", userId: user.id, email: user.email ?? null });
        } catch {
          // القاعدة المحلية محجوبة: نبقى على الضيف ولا نخفي بياناته.
          if (!cancelled) setSession({ status: "guest", userId: GUEST_USER_ID, email: null });
        }
      };

      // قراءة محلية (تعمل بدون نت): تكفي لمعرفة «من صاحب نسخة هذا الجهاز».
      const { data } = await client.auth.getSession();
      await apply(data.session?.user ?? null);
      const sub = client.auth.onAuthStateChange((event, next) => {
        if (event === "SIGNED_OUT") void apply(null);
        else if (event === "SIGNED_IN" || event === "USER_UPDATED") void apply(next?.user ?? null);
      });
      unsubscribe = () => sub.data.subscription.unsubscribe();
      if (cancelled) unsubscribe();
    })().catch(() => {
      if (!cancelled) setSession({ status: "guest", userId: GUEST_USER_ID, email: null });
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
      void syncRef.current?.signOut();
      syncRef.current = null;
    };
  }, []);

  const clearMoved = useCallback(() => setMoved(0), []);
  const markSignedOut = useCallback(async () => {
    await syncRef.current?.signOut();
    setSession({ status: "guest", userId: GUEST_USER_ID, email: null });
  }, []);

  const value = useMemo<AccountState>(
    () => ({ configured: publicEnv.accountsConfigured, ...session, moved, clearMoved, markSignedOut }),
    [session, moved, clearMoved, markSignedOut],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
