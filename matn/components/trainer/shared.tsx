"use client";

import { useCallback } from "react";
import { useLibrary } from "@/components/coach/hooks";
import { failMessage, statusMessage } from "@/components/partner/parts";
import { useToast } from "@/components/ui";
import { api } from "@/lib/auth/client";
import type { Localized } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";

export const TEXTAREA =
  "w-full rounded-md border border-border-strong bg-surface px-4 py-3 text-base text-fg outline-none transition-ui hover:border-fg focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid";
export const SELECT = "min-h-touch-lg w-full max-w-xl rounded-md border border-border-strong bg-surface px-4 text-base text-fg transition-ui hover:border-fg";

type Method = "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * فعل على /api/trainer: يرجع البيانات عند النجاح (status = ok) وإلا يعرض السبب ويرجع null.
 * لا تفاؤل في الواجهة: الحالة تُعاد قراءتها من السيرفر بعد كل فعل.
 */
export function useAct() {
  const { t } = useT();
  const toast = useToast();
  return useCallback(
    async <T extends { status?: string }>(path: string, method: Method, body: unknown): Promise<T | null> => {
      const res = await api<T>(path, { method, body });
      if (!res.ok) {
        toast.show({ tone: "danger", message: failMessage(t, res) });
        return null;
      }
      if (res.data.status !== undefined && res.data.status !== "ok") {
        toast.show({ tone: "danger", message: statusMessage(t, res.data.status) });
        return null;
      }
      return res.data;
    },
    [t, toast],
  );
}

/** اسم تمرين من المكتبة، وإلا الاسم المحفوظ مع البرنامج، وإلا المعرّف كما هو (لا تخمين). */
export function useExerciseName(): (exerciseId: string, fallback?: Localized | null) => string {
  const { pick } = useT();
  const library = useLibrary();
  return useCallback(
    (exerciseId, fallback) => {
      const entry = library?.get(exerciseId);
      return entry ? pick(entry.name) : fallback ? pick(fallback) : exerciseId;
    },
    [library, pick],
  );
}

/** ما يراه المدرب، بنفس الترتيب في شاشة الموافقة وفي صفحة «مدربي». */
export const SCOPE_SEES: readonly MessageKey[] = ["trainer.scope.program", "trainer.scope.logs", "trainer.scope.adherence", "trainer.scope.prs"];
export const SCOPE_NEVER: readonly MessageKey[] = ["trainer.scope.never.cycle", "trainer.scope.never.photos", "trainer.scope.never.measurements", "trainer.scope.never.notes", "trainer.scope.never.profile", "trainer.scope.never.nutrition"];

export function ScopeList({ bodyWeight }: { bodyWeight: boolean | null }) {
  const { t } = useT();
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-testid="trainer-scope">
      <div>
        <h4 className="text-sm font-medium text-muted">{t("trainer.scope.sees")}</h4>
        <ul className="mt-1 flex list-disc flex-col gap-0.5 ps-5">
          {SCOPE_SEES.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
          {bodyWeight === true && <li data-testid="trainer-scope-weight">{t("trainer.scope.weight")}</li>}
        </ul>
      </div>
      <div>
        <h4 className="text-sm font-medium text-muted">{t("trainer.scope.never")}</h4>
        <ul className="mt-1 flex list-disc flex-col gap-0.5 ps-5">
          {SCOPE_NEVER.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
          {bodyWeight === false && <li>{t("trainer.scope.never.weight")}</li>}
        </ul>
      </div>
    </div>
  );
}
