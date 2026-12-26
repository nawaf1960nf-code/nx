"use client";

import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "@/lib/env/zod-csp";
import type { VaultClient, VaultStatus } from "@/lib/crypto/vault-client";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { publicEnv } from "@/lib/env/public";
import type { AccountSync, GuestChoice, GuestDecision, GuestDecisionStore } from "./account-sync";

/**
 * حالة الحساب في المتصفح. للعرض وتشغيل المزامنة فقط: كل قرار صلاحية يُتخذ في السيرفر والقاعدة.
 * إذا الحسابات غير مفعّلة في هذا النشر فلا تُحمَّل مكتبة سوبابيس أصلًا والكل ضيف.
 */

export type AccountStatus = "disabled" | "loading" | "guest" | "user";

export interface VaultState {
  status: VaultStatus;
  /** سجلات خاصة محجوزة في آخر مزامنة لأن المفتاح غير موجود على هذا الجهاز. */
  held: number;
}

export interface AccountState {
  /** هل الحسابات مفعّلة في هذا النشر؟ */
  configured: boolean;
  status: AccountStatus;
  /** معرّف الحساب، أو معرّف الضيف. */
  userId: string;
  email: string | null;
  /** سجلات ضيف على هذا الجهاز تنتظر قرار صاحبه (AUD-01). ما دامت أكبر من صفر: لا نقل ولا مزامنة. */
  guestPending: number;
  /** سجلات ضيف باقية على الجهاز بقرار «أبقها على الجهاز فقط». */
  guestKept: number;
  /** قرار صاحب الجهاز. يرجع عدد السجلات التي انتقلت للحساب. */
  resolveGuest: (choice: GuestChoice) => Promise<number>;
  /** تشفير البيانات الخاصة (سجل الدورة وقياسات الجسم) على الجهاز. */
  vault: VaultState;
  /** عميل التشفير للحساب الحالي، أو null للضيف. الأفعال (ضبط/فك/تغيير) تُستدعى منه ثم `vaultChanged`. */
  vaultClient: VaultClient | null;
  /** بعد أي فعل على عبارة السر: يحدّث الحالة ويسحب السجلات التي كانت محجوزة. */
  vaultChanged: () => Promise<void>;
  /** يوقف المزامنة ويعيد الواجهة لوضع الضيف (يُستدعى بعد نجاح /api/auth/logout). */
  markSignedOut: () => Promise<void>;
}

const NO_VAULT: VaultState = { status: "unknown", held: 0 };

const DEFAULT: AccountState = {
  configured: publicEnv.accountsConfigured,
  status: publicEnv.accountsConfigured ? "loading" : "disabled",
  userId: GUEST_USER_ID,
  email: null,
  guestPending: 0,
  guestKept: 0,
  resolveGuest: async () => 0,
  vault: NO_VAULT,
  vaultClient: null,
  vaultChanged: async () => {},
  markSignedOut: async () => {},
};

const AccountContext = createContext<AccountState>(DEFAULT);

export function useAccount(): AccountState {
  return useContext(AccountContext);
}

/** قرار «بيانات الضيف» لكل حساب على هذا الجهاز. إذا التخزين محجوب: يُسأل في كل مرة (الاتجاه الآمن). */
const DECISION_PREFIX = "matn-guest-choice:";
const browserDecisions: GuestDecisionStore = {
  get(userId) {
    try {
      const v = window.localStorage.getItem(DECISION_PREFIX + userId);
      return v === "moved" || v === "kept" ? (v as GuestDecision) : null;
    } catch {
      return null;
    }
  },
  set(userId, decision) {
    try {
      window.localStorage.setItem(DECISION_PREFIX + userId, decision);
    } catch {
      /* يُسأل من جديد في الزيارة القادمة */
    }
  },
};

// نوافذ الحساب (سؤال بيانات الضيف، تنبيه عبارة السر) تُحمَّل فقط لمن دخل بحساب.
const AccountDialogs = lazy(() => import("@/components/account/account-dialogs"));

interface SessionState {
  status: AccountStatus;
  userId: string;
  email: string | null;
  guestPending: number;
  guestKept: number;
}

const GUEST_SESSION: SessionState = { status: "guest", userId: GUEST_USER_ID, email: null, guestPending: 0, guestKept: 0 };

export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ ...GUEST_SESSION, status: DEFAULT.status });
  const [vault, setVault] = useState<VaultState>(NO_VAULT);
  const [vaultClient, setVaultClient] = useState<VaultClient | null>(null);
  const syncRef = useRef<AccountSync | null>(null);
  const vaultRef = useRef<VaultClient | null>(null);

  useEffect(() => {
    if (!publicEnv.accountsConfigured) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    (async () => {
      // تحميل عند الحاجة فقط: نشر بلا حسابات لا ينزّل هذه الحزم.
      const [{ getBrowserSupabase }, { AccountSync: AccountSyncClass }, { getDb, getRepo }, { SupabaseTransport }, { encryptingRpc }, { VaultClient: VaultClientClass }, { browserDeviceKeyStore }] =
        await Promise.all([
          import("@/lib/supabase/browser"),
          import("./account-sync"),
          import("@/lib/db"),
          import("@/lib/sync/supabase-transport"),
          import("@/lib/crypto/encrypting-rpc"),
          import("@/lib/crypto/vault-client"),
          import("@/lib/crypto/device-key"),
        ]);
      const client = getBrowserSupabase();
      if (!client || cancelled) return;
      const deviceKeys = browserDeviceKeyStore();

      const makeVault = (userId: string) =>
        new VaultClientClass(
          userId,
          {
            read: async () => {
              const { data, error } = await client.from("user_keys").select("kdf, iterations, salt, wrapped_key").eq("user_id", userId).maybeSingle();
              if (error) throw new Error("user_keys");
              return data as { kdf: string; iterations: number; salt: string; wrapped_key: string } | null;
            },
            insert: async (row) => {
              const { error } = await client.from("user_keys").insert(row);
              if (error) throw new Error("user_keys");
            },
            update: async (row) => {
              const { error } = await client.from("user_keys").update({ iterations: row.iterations, salt: row.salt, wrapped_key: row.wrapped_key }).eq("user_id", userId);
              if (error) throw new Error("user_keys");
            },
          },
          deviceKeys,
        );

      const sync = new AccountSyncClass({
        db: getDb(),
        reownGuestData: (id) => getRepo().reownGuestData(id),
        decisions: browserDecisions,
        // السجلات الخاصة تُشفَّر قبل الرفع؛ بلا مفتاح على هذا الجهاز تبقى في الصندوق الصادر.
        createTransport: () =>
          new SupabaseTransport(
            encryptingRpc(client, {
              getKey: () => vaultRef.current?.getKey() ?? Promise.resolve(null),
              onHeld: (_direction, count) => {
                if (!cancelled) setVault((v) => ({ ...v, held: Math.max(v.held, count) }));
              },
            }),
          ),
      });
      syncRef.current = sync;

      const apply = async (user: { id: string; email?: string | null } | null) => {
        if (cancelled) return;
        if (!user) {
          await sync.signOut();
          // انتهت الجلسة: المفتاح المفكوك لا يبقى على الجهاز.
          await vaultRef.current?.forget().catch(() => undefined);
          vaultRef.current = null;
          if (!cancelled) {
            setVaultClient(null);
            setVault(NO_VAULT);
            setSession(GUEST_SESSION);
          }
          return;
        }
        try {
          if (vaultRef.current === null || sync.userId !== user.id) {
            const next = makeVault(user.id);
            vaultRef.current = next;
            // قبل بدء المزامنة: حتى لا تُحجز سجلات لمجرد أن المفتاح لم يُقرأ بعد.
            const status = await next.refresh();
            if (cancelled) return;
            setVaultClient(next);
            setVault({ status, held: 0 });
          }
          // لا نقل ولا مزامنة قبل قرار صاحب الجهاز إن كانت عليه بيانات ضيف (AUD-01).
          const result = await sync.signIn(user.id);
          if (cancelled) return;
          setSession({ status: "user", userId: user.id, email: user.email ?? null, guestPending: result.pendingGuest, guestKept: result.keptGuest });
        } catch {
          // القاعدة المحلية محجوبة: نبقى على الضيف ولا نخفي بياناته.
          if (!cancelled) setSession(GUEST_SESSION);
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
      if (!cancelled) setSession(GUEST_SESSION);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
      void syncRef.current?.signOut();
      syncRef.current = null;
      vaultRef.current = null;
    };
  }, []);

  const resolveGuest = useCallback(async (choice: GuestChoice) => {
    const sync = syncRef.current;
    if (!sync) return 0;
    const moved = await sync.resolveGuest(choice);
    setSession((s) => ({ ...s, guestPending: 0, guestKept: choice === "keep" ? Math.max(s.guestPending, s.guestKept) : 0 }));
    return moved;
  }, []);

  const vaultChanged = useCallback(async () => {
    const current = vaultRef.current;
    if (!current) return;
    setVault({ status: current.status, held: 0 });
    if (current.status === "unlocked") await syncRef.current?.pullAgain().catch(() => null);
  }, []);

  const markSignedOut = useCallback(async () => {
    await syncRef.current?.signOut();
    // المفتاح المفكوك لا يبقى على الجهاز بعد الخروج.
    await vaultRef.current?.forget().catch(() => undefined);
    vaultRef.current = null;
    setVaultClient(null);
    setVault(NO_VAULT);
    setSession(GUEST_SESSION);
  }, []);

  const value = useMemo<AccountState>(
    () => ({ configured: publicEnv.accountsConfigured, ...session, resolveGuest, vault, vaultClient, vaultChanged, markSignedOut }),
    [session, resolveGuest, vault, vaultClient, vaultChanged, markSignedOut],
  );
  return (
    <AccountContext.Provider value={value}>
      {children}
      {session.status === "user" && (
        <Suspense fallback={null}>
          <AccountDialogs />
        </Suspense>
      )}
    </AccountContext.Provider>
  );
}
