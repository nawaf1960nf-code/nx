"use client";

import { SkipForward, X } from "lucide-react";
import { Button, IconButton, cn } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { useNow } from "@/lib/workout/hooks";
import { isRestOver, remainingSec, restProgress, type RestState } from "@/lib/workout/timer";
import { Clock } from "./shared";

/**
 * مؤقت الراحة: يظهر تلقائيًا بعد كل مجموعة. الباقي يُحسب من طابع البداية المحفوظ،
 * فإغلاق الصفحة أو قفل الشاشة لا يوقفه ولا يعيده من الأول.
 */
export function RestTimer({ rest, onSkip, onAdd, nextHint }: { rest: RestState; onSkip: () => void; onAdd: () => void; nextHint?: string }) {
  const { t } = useT();
  const now = useNow(true, 250);
  const over = isRestOver(rest, now);
  const remaining = remainingSec(rest, now);
  const progress = restProgress(rest, now);
  const overBy = Math.max(0, Math.floor((now - rest.startedAt) / 1000) - rest.durationSec);
  return (
    <div
      role="timer"
      aria-label={t("workout.rest.title")}
      data-testid="rest-timer"
      data-over={over}
      className={cn("overflow-hidden rounded-2xl border shadow-e2", over ? "border-success bg-success-soft" : "border-border-strong bg-raised")}
    >
      <div className="flex items-center gap-2 px-4 py-3">
        <div className="flex-1">
          <p className="text-sm font-bold text-muted">{over ? t("workout.rest.over") : t("workout.rest.title")}</p>
          <p className="leading-none">
            {over ? <Clock seconds={overBy} className="text-4xl text-success" /> : <Clock seconds={remaining} className="text-4xl sm:text-5xl" />}
            <span className="sr-only" data-testid="rest-remaining">
              {remaining}
            </span>
          </p>
          {nextHint && <p className="mt-1 truncate text-sm text-muted">{nextHint}</p>}
        </div>
        <Button variant="secondary" size="md" onClick={onAdd} data-testid="rest-add" className="shrink-0 px-2.5">
          <span aria-hidden="true">+</span>
          {t("workout.rest.add30")}
        </Button>
        {over ? (
          <IconButton label={t("workout.rest.dismiss")} icon={<X />} onClick={onSkip} data-testid="rest-skip" />
        ) : (
          <Button variant="secondary" size="md" iconStart={<SkipForward />} onClick={onSkip} data-testid="rest-skip" className="shrink-0 px-2.5">
            {t("workout.rest.skip")}
          </Button>
        )}
      </div>
      <div className="h-1.5 bg-border" aria-hidden="true">
        <div className={cn("h-full origin-left rtl:origin-right", over ? "bg-success" : "bg-accent")} style={{ width: `${Math.round(progress * 1000) / 10}%` }} />
      </div>
    </div>
  );
}
