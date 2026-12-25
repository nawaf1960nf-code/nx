"use client";

import { useState } from "react";
import { SyncBadge, type SyncBadgeState } from "@/components/ui";
import { useSyncStatus } from "@/lib/db/hooks";
import { isGuest, useUserId } from "@/lib/session/user";
import { SyncSheet } from "./sync-sheet";

const LEVEL_TO_BADGE = { device: "local", account: "synced", problem: "problem" } as const satisfies Record<string, SyncBadgeState>;

/**
 * مؤشر الحفظ الدائم: ثلاث حالات فقط، وضغطه يفتح ورقة تشرح الحالة وتعرض التعارضات.
 * أثناء قراءة القاعدة: الضيف حالته «على الجوال» دائمًا (لا حساب يرفع إليه)، وغيره ننتظر الحقيقة.
 */
export function SyncIndicator({ className }: { className?: string }) {
  const userId = useUserId();
  const status = useSyncStatus(userId);
  const [open, setOpen] = useState(false);

  const state: SyncBadgeState | null = status ? LEVEL_TO_BADGE[status.level] : isGuest(userId) ? "local" : null;
  if (!state) return null;

  return (
    <>
      <span data-testid="sync-indicator" data-sync-state={state} className={className}>
        <SyncBadge state={state} onClick={() => setOpen(true)} />
      </span>
      <SyncSheet open={open} onClose={() => setOpen(false)} status={status} />
    </>
  );
}
