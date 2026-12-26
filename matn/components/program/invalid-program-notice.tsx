"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { useT } from "@/lib/i18n/react";
import { useUserId } from "@/lib/session/user";
import { useInvalidActivePrograms } from "@/lib/workout/program-state";

/**
 * D-01: برنامج نشط وصل بشكل غير صالح (ملف مستورد قديم، أو سجل من جهاز آخر) لا يُعرض ولا يُسقط الشاشات.
 * نقول ذلك صراحة ونترك للمستخدم إيقافه: السجل لا يُحذف ولا يُعدَّل بصمت.
 */
export function InvalidProgramNotice() {
  const { t } = useT();
  const userId = useUserId();
  const invalid = useInvalidActivePrograms(userId);
  const [busy, setBusy] = useState(false);
  if (invalid.length === 0) return null;

  async function stop() {
    setBusy(true);
    try {
      for (const record of invalid) await getRepo().updateRecord("userPrograms", record.id, { active: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section role="alert" data-testid="program-invalid" className="mb-4 flex flex-col gap-3 rounded-2xl border border-danger bg-danger-soft p-4 text-fg">
      <div className="flex items-start gap-3">
        <TriangleAlert className="mt-1 size-6 shrink-0 text-danger" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold">{t("program.invalid.title")}</h2>
          <p className="mt-1">{t("program.invalid.body")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void stop()} loading={busy} data-testid="program-invalid-stop">
          {t("program.invalid.stop")}
        </Button>
        <Link href="/program" className={buttonClasses({ variant: "ghost" })}>
          {t("program.invalid.choose")}
        </Link>
      </div>
    </section>
  );
}
