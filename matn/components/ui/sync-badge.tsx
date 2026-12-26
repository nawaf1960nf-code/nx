"use client";

import { CloudCheck, Smartphone, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { SyncState } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "./cn";

/** ثلاث حالات فقط يراها المستخدم. */
export type SyncBadgeState = "local" | "synced" | "problem";

/** يحوّل حالة السجل في القاعدة إلى ما يُعرض: التعارض والخطأ كلاهما «فيه مشكلة». */
export function toSyncBadgeState(state: SyncState): SyncBadgeState {
  if (state === "synced") return "synced";
  if (state === "local") return "local";
  return "problem";
}

const CONFIG: Record<SyncBadgeState, { icon: typeof Smartphone; label: MessageKey; hint: MessageKey; tone: string }> = {
  local: { icon: Smartphone, label: "sync.local", hint: "sync.local.hint", tone: "bg-info-soft text-info" },
  synced: { icon: CloudCheck, label: "sync.synced", hint: "sync.synced.hint", tone: "bg-success-soft text-success" },
  problem: { icon: TriangleAlert, label: "sync.problem", hint: "sync.problem.hint", tone: "bg-danger-soft text-danger" },
};

export interface SyncBadgeProps {
  state: SyncBadgeState;
  /** عند تمريره تصير الشارة زرًا (يفتح تفاصيل الحفظ). */
  onClick?: () => void;
  className?: string;
}

/**
 * مؤشر الحفظ: أيقونة + نص دائمًا (لا لون وحده). التغيير يُعلَن بهدوء لقارئ الشاشة.
 */
export function SyncBadge({ state, onClick, className }: SyncBadgeProps) {
  const { t } = useT();
  const { icon: Icon, label, hint, tone } = CONFIG[state];
  const classes = cn(
    "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-[background-color,color] duration-(--dur-base)",
    tone,
    className,
  );
  // تغيّر الحالة (على الجوال ← في حسابك ← مشكلة) يُختم بحركة قصيرة؛ أول رسم بلا حركة.
  const [seen, setSeen] = useState({ state, changed: false });
  if (seen.state !== state) setSeen({ state, changed: true });
  const content = (
    <>
      <Icon key={state} className={cn("size-4 shrink-0", seen.changed && "animate-stamp")} aria-hidden="true" />
      <span key={`${state}-label`} className={cn("truncate", seen.changed && "animate-fade-in")}>
        {t(label)}
      </span>
    </>
  );

  if (onClick) {
    return (
      // الشكل 32 والهدف 48: المساحة الشفافة حول الشارة تلتقط اللمس.
      <button type="button" onClick={onClick} title={t(hint)} className="group inline-flex min-h-touch max-w-full items-center rounded-full">
        <span role="status" className={cn(classes, "transition-ui group-hover:brightness-95 group-active:scale-[0.97]")}>
          {content}
        </span>
      </button>
    );
  }
  return (
    <span role="status" title={t(hint)} className={classes}>
      {content}
    </span>
  );
}
