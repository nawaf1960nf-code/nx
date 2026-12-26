"use client";

import Link from "next/link";
import { BadgeCheck, ChevronLeft, ChevronRight, Dumbbell, PersonStanding, StretchHorizontal, Timer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { cn } from "@/components/ui";
import { NAV_FORWARD, SharedElement } from "@/components/ui/motion";
import type { Level } from "@/lib/domain/types";
import type { ExerciseIndexEntry } from "@/lib/exercises";
import { Ltr, useT } from "@/lib/i18n/react";
import { equipmentKey, levelKey } from "./taxonomy";

const LEVEL_BARS: Record<Level, number> = { beginner: 1, intermediate: 2, advanced: 3 };

/** المستوى كثلاثة أعمدة متصاعدة + نص: الحالة لا تعتمد على اللون وحده. */
export function LevelMark({ level, showText = false }: { level: Level; showText?: boolean }) {
  const { t } = useT();
  const filled = LEVEL_BARS[level];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={cn("w-1 rounded-full", n <= filled ? "bg-fg" : "bg-border")} style={{ height: `${n * 33.3}%` }} />
        ))}
      </span>
      <span className={showText ? "text-sm" : "sr-only"}>{t(levelKey(level))}</span>
    </span>
  );
}

function Placeholder({ entry }: { entry: ExerciseIndexEntry }) {
  const Icon =
    entry.category === "stretch" || entry.category === "mobility"
      ? StretchHorizontal
      : entry.category === "conditioning" || entry.category === "plyometric"
        ? Timer
        : entry.equipment.every((q) => q === "bodyweight" || q === "pullup_bar" || q === "dip_bars")
          ? PersonStanding
          : Dumbbell;
  return <Icon className="size-7 text-subtle" strokeWidth={1.75} aria-hidden="true" />;
}

export function ExerciseThumb({ entry, className }: { entry: ExerciseIndexEntry; className?: string }) {
  // صورة تعذّر تحميلها (بدون نت ولم تُخزَّن) تُستبدل برمز النوع بدل أيقونة صورة مكسورة.
  const [failed, setFailed] = useState(false);
  const src = entry.review.image && !failed ? entry.media.images[0] : undefined;
  return (
    <span className={cn("flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sunken shadow-plate", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- الصورة تُخدم كما هي من public حتى يخزّنها الـ Service Worker بنفس العنوان للعمل بدون نت.
        <img src={src} alt="" loading="lazy" decoding="async" width={64} height={64} className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <Placeholder entry={entry} />
      )}
    </span>
  );
}

export interface ExerciseRowProps {
  entry: ExerciseIndexEntry;
  /** عنصر في نهاية الصف بدل سهم الانتقال (أزرار تبديل/حذف). */
  trailing?: ReactNode;
  /** سطر إضافي تحت الاسم (مجموعات × تكرارات). */
  detail?: ReactNode;
  className?: string;
  /** الصورة عنصر مشترك مع صفحة التمرين (فقط حيث لا يتكرر التمرين في نفس الصفحة). */
  shared?: boolean;
}

/**
 * صف تمرين: صورة البداية (أو رمز نوعه)، الاسم بلغة الواجهة، الاسم باللغة الأخرى،
 * ثم العضلة الأساسية والمعدات والمستوى. الصف كله رابط لصفحة التمرين.
 */
export function ExerciseRow({ entry, trailing, detail, className, shared = false }: ExerciseRowProps) {
  const { t, pick, locale, dir } = useT();
  const other = locale === "ar" ? entry.name.en : entry.name.ar;
  const muscle = entry.primary[0];
  const gear = entry.equipment.filter((q) => q !== "bench").slice(0, 2);
  const Chevron = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Link
        href={`/library/${entry.id}`}
        data-testid="exercise-row"
        data-exercise-id={entry.id}
        transitionTypes={NAV_FORWARD}
        className="group flex min-h-touch-xl min-w-0 flex-1 items-center gap-3 rounded-lg py-2 ps-1 pe-1 press hover:bg-sunken active:bg-border"
      >
        {shared ? (
          <SharedElement name={`exercise-${entry.id}`}>
            <ExerciseThumb entry={entry} />
          </SharedElement>
        ) : (
          <ExerciseThumb entry={entry} />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-display font-bold">{pick(entry.name)}</span>
            {entry.review.text && <BadgeCheck className="size-4 shrink-0 text-accent-graphic" aria-hidden="true" />}
          </span>
          {locale === "ar" ? <Ltr className="truncate text-start text-sm text-muted">{other}</Ltr> : <bdi lang="ar" className="truncate text-sm text-muted">{other}</bdi>}
          {detail ?? (
            <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
              {muscle && <span className="truncate font-medium text-fg">{MUSCLE_NAMES[muscle][locale]}</span>}
              {gear.length > 0 && <span className="truncate">{gear.map((q) => t(equipmentKey(q))).join(locale === "ar" ? "، " : ", ")}</span>}
              <LevelMark level={entry.level} />
            </span>
          )}
        </span>
        {!trailing && <Chevron className="size-5 shrink-0 text-subtle transition-ui group-hover:text-fg group-hover:ltr:translate-x-1 group-hover:rtl:-translate-x-1" aria-hidden="true" />}
      </Link>
      {trailing}
    </div>
  );
}
