"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CalendarRange, Check, ChevronsDown, ChevronsUp, Minus } from "lucide-react";
import { useMemo } from "react";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { Button, EmptyState, Skeleton, SkeletonGroup, cn } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { MuscleId } from "@/lib/domain/types";
import { VOLUME_RANGE, addDays, buildWeekMap, localDateOf, weekStart, type MuscleVolume, type VolumeStatus, type WeekMap } from "@/lib/engine";
import type { ExerciseLibrary } from "@/lib/exercises";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { useUserId } from "@/lib/session/user";
import { useUserLevel } from "@/components/coach/hooks";
import { Stagger } from "@/components/ui/motion";

/** المدى من مستوى المستخدم (اختبار المستوى ثم جواب الإعداد الأولي). «متوسط» فقط إذا لم نعرف المستوى بعد. */
export const WEEK_LEVEL = "intermediate" as const;
type VolumeRange = (typeof VOLUME_RANGE)[keyof typeof VOLUME_RANGE];

const STATUS: Record<VolumeStatus, { label: MessageKey; icon: typeof Check; tone: string }> = {
  low: { label: "week.status.short.low", icon: ChevronsDown, tone: "text-info" },
  ok: { label: "week.status.short.ok", icon: Check, tone: "text-success" },
  high: { label: "week.status.short.high", icon: ChevronsUp, tone: "text-danger" },
  untracked: { label: "week.status.short.untracked", icon: Minus, tone: "text-muted" },
};

export interface WeekData {
  map: WeekMap;
  totalSets: number;
  /** 0..1 لكل عضلة اشتغلت: نسبة مجموعاتها إلى الحد الأعلى (20). */
  heat: Partial<Record<MuscleId, number>>;
  /** مدى المجموعات الأسبوعي لمستوى المستخدم. */
  range: VolumeRange;
}

/** خريطة هذا الأسبوع (من السبت) من مجموعات المستخدم المسجلة فعلًا في القاعدة المحلية. */
export function useWeekData(library: ExerciseLibrary | null): WeekData | undefined {
  const userId = useUserId();
  const sets = useLiveQuery(() => getRepo().listRecords("sets", userId), [userId], undefined);
  const user = useUserLevel();
  return useMemo(() => {
    if (!sets || !library || user === undefined) return undefined;
    const level = user.level ?? WEEK_LEVEL;
    const range = VOLUME_RANGE[level];
    const tzOffsetMin = -new Date().getTimezoneOffset();
    const start = weekStart(localDateOf(new Date().toISOString(), tzOffsetMin));
    const map = buildWeekMap({ sets, exercises: library.all(), weekStart: start, level, tzOffsetMin });
    const heat: Partial<Record<MuscleId, number>> = {};
    for (const total of map.totals) if (total.sets > 0) heat[total.muscle] = Math.max(0.15, Math.min(1, total.sets / range.max));
    return { map, totalSets: map.days.reduce((sum, day) => sum + day.totalSets, 0), heat, range };
  }, [sets, library, user]);
}

function MuscleRow({ volume, range: RANGE }: { volume: MuscleVolume; range: VolumeRange }) {
  const { t, locale } = useT();
  const status = STATUS[volume.status];
  const Icon = status.icon;
  // المسار يمثل 0..30 مجموعة؛ المنطقة المظللة هي المدى 10–20.
  const scale = RANGE.max * 1.5;
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  return (
    <li className="py-2.5" data-testid="week-muscle" data-muscle={volume.muscle} data-status={volume.status} data-sets={volume.sets}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{MUSCLE_NAMES[volume.muscle][locale]}</span>
        <span className="flex items-center gap-2 text-sm">
          <span className={cn("inline-flex items-center gap-1 font-medium", status.tone)}>
            <Icon className="size-4" aria-hidden="true" />
            {t(status.label)}
          </span>
          <span className="font-display text-lg font-bold">
            <Num value={volume.sets} maxFraction={1} />
          </span>
        </span>
      </div>
      <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
        <span className="absolute inset-y-0 bg-border" style={{ insetInlineStart: pct(RANGE.min), width: pct(RANGE.max - RANGE.min) }} />
        <span className="bar-grow absolute inset-y-0 start-0 rounded-full bg-accent-graphic" style={{ width: pct(volume.sets) }} />
      </div>
    </li>
  );
}

export function WeekMapPanel({ data, onPick }: { data: WeekData | undefined; onPick: () => void }) {
  const { t, date } = useT();
  if (!data) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-20" />
        <Skeleton className="h-10" />
      </SkeletonGroup>
    );
  }
  const { map, totalSets } = data;
  const day = (iso: string) => date(new Date(`${iso}T12:00:00Z`), { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
  const worked = map.totals.filter((total) => total.sets > 0).sort((a, b) => b.sets - a.sets);

  return (
    <section aria-labelledby="week-title" data-testid="week-map" data-total-sets={totalSets}>
      <h2 id="week-title" className="font-display text-xl font-bold">
        {t("week.title")}
      </h2>
      <p className="text-sm text-muted">{t("week.range", { from: day(map.weekStart), to: day(addDays(map.weekStart, 6)) })}</p>

      {totalSets === 0 ? (
        <EmptyState
          headingLevel={3}
          icon={<CalendarRange />}
          title={t("week.empty.title")}
          body={t("week.empty.body")}
          action={
            <Button variant="secondary" onClick={onPick}>
              {t("week.empty.action")}
            </Button>
          }
        />
      ) : (
        <>
          <p className="mt-4 flex items-baseline gap-2">
            <span className="font-display text-4xl font-extrabold" data-testid="week-total">
              <Num value={totalSets} />
            </span>
            <span className="text-muted">{t("week.total")}</span>
          </p>
          <h3 className="mt-5 text-sm font-bold text-muted">{t("week.list.title")}</h3>
          <Stagger as="ul" className="divide-y divide-border">
            {worked.map((volume) => (
              <MuscleRow key={volume.muscle} volume={volume} range={data.range} />
            ))}
          </Stagger>
        </>
      )}

      <div className="mt-5 rounded-xl bg-sunken p-4">
        <h3 className="text-sm font-bold">{t("week.legend")}</h3>
        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
          {(
            [
              ["low", "week.status.low"],
              ["ok", "week.status.ok"],
              ["high", "week.status.high"],
            ] as const
          ).map(([id, label]) => {
            const Icon = STATUS[id].icon;
            return (
              <li key={id} className="flex items-center gap-2">
                <Icon className={cn("size-4 shrink-0", STATUS[id].tone)} aria-hidden="true" />
                {t(label, { min: data.range.min, max: data.range.max })}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-sm text-muted">{t("week.explain", { min: data.range.min, max: data.range.max })}</p>
      </div>
    </section>
  );
}
