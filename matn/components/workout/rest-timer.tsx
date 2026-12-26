"use client";

import { SkipForward, X } from "lucide-react";
import { Button, IconButton, cn } from "@/components/ui";
import { TickRing } from "@/components/ui/motion";
import { useT } from "@/lib/i18n/react";
import { useNow } from "@/lib/workout/hooks";
import { isRestOver, remainingSec, restProgress, type RestState } from "@/lib/workout/timer";
import { Clock } from "./shared";

/** آخر ثوانٍ: الرقم ينبض مع كل ثانية. */
const URGENT_SEC = 10;

/**
 * مؤقت الراحة: يظهر تلقائيًا بعد كل مجموعة. الباقي يُحسب من طابع البداية المحفوظ،
 * فإغلاق الصفحة أو قفل الشاشة لا يوقفه ولا يعيده من الأول.
 * الحلقة قرص بتدريجات يفرغ مع الوقت: قيمتها من نفس الحساب (كل ربع ثانية) مع انتقال خطي بين القيم،
 * فتبدو متصلة وتبقى صحيحة بعد الرجوع من الخلفية.
 */
export function RestTimer({ rest, onSkip, onAdd, nextHint }: { rest: RestState; onSkip: () => void; onAdd: () => void; nextHint?: string }) {
  const { t } = useT();
  const now = useNow(true, 250);
  const over = isRestOver(rest, now);
  const remaining = remainingSec(rest, now);
  const progress = restProgress(rest, now);
  const overBy = Math.max(0, Math.floor((now - rest.startedAt) / 1000) - rest.durationSec);
  const urgent = !over && remaining <= URGENT_SEC;
  const shown = over ? overBy : remaining;
  return (
    <div
      role="timer"
      aria-label={t("workout.rest.title")}
      data-testid="rest-timer"
      data-over={over}
      data-urgent={urgent || undefined}
      className={cn(
        "relative flex animate-pop-in flex-wrap items-center gap-3 overflow-hidden rounded-2xl p-3 shadow-e3 transition-[background-color] duration-(--dur-base) sm:gap-5 sm:p-4",
        over ? "bg-success-soft" : "bg-raised",
      )}
    >
      <div className="relative aspect-square w-30 max-w-full shrink-0 lg:w-36" data-testid="rest-ring">
        <TickRing value={over ? 1 : 1 - progress} tone={over ? "success" : "accent"} thickness={urgent ? 9 : 7} transitionMs={over ? 320 : 250} />
        {/* لحظة «يلا»: حلقة تتسع مرة واحدة عند انتهاء الراحة. */}
        {over && <span aria-hidden="true" className="absolute inset-2 animate-ring-pulse rounded-full border-4 border-success" />}
        <p className="absolute inset-0 flex items-center justify-center leading-none">
          {/* المفتاح يتغير كل ثانية في آخر عشر ثوانٍ فتُعاد نبضة الرقم. */}
          <span key={urgent ? remaining : over ? "over" : "run"} className="inline-block" style={urgent ? { animation: "tick-beat var(--dur-slow) var(--ease-spring)" } : over ? { animation: "go-flash var(--dur-slower) var(--ease-spring)" } : undefined}>
            <Clock seconds={shown} className={cn(shown >= 600 ? "text-xl" : "text-2xl lg:text-3xl", over && "text-success")} />
          </span>
          <span className="sr-only" data-testid="rest-remaining">
            {remaining}
          </span>
        </p>
      </div>
      <div className="flex min-w-[min(100%,8rem)] flex-1 flex-col gap-2">
        <div className="min-w-0">
          <p className={cn("font-display text-lg font-bold leading-tight", over && "text-success")}>{over ? t("workout.rest.over") : t("workout.rest.title")}</p>
          {nextHint && <p className="truncate text-sm text-muted">{nextHint}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="md" onClick={onAdd} data-testid="rest-add" className="shrink-0 px-3">
            <span aria-hidden="true">+</span>
            {t("workout.rest.add30")}
          </Button>
          {over ? (
            <IconButton label={t("workout.rest.dismiss")} icon={<X />} variant="secondary" onClick={onSkip} data-testid="rest-skip" />
          ) : (
            <Button variant="secondary" size="md" iconStart={<SkipForward />} onClick={onSkip} data-testid="rest-skip" className="shrink-0 px-3">
              {t("workout.rest.skip")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
