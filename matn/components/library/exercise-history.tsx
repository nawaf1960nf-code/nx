"use client";

import { History } from "lucide-react";
import { ButtonLink, EmptyState, Skeleton, SkeletonGroup } from "@/components/ui";
import { isRouteReady } from "@/components/shell/nav";
import { useLastPerformances } from "@/lib/db/hooks";
import type { SetLog, Unit } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { formatSetWeight } from "@/lib/units";

/** عدد الجلسات التي نقرؤها لحساب «أفضل مجموعة» (أكثر من كافٍ لسنوات من نفس التمرين). */
const HISTORY_DEPTH = 500;

/** ترتيب «الأفضل»: الأثقل، ثم الأكثر تكرارًا، ثم الأطول مدة/مسافة (لتمارين بلا وزن). */
function better(a: SetLog, b: SetLog): boolean {
  const key = (s: SetLog) => [s.weightG ?? 0, s.reps ?? 0, s.durationSec ?? 0, s.distanceM ?? 0];
  const ka = key(a);
  const kb = key(b);
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] > kb[i];
  return false;
}

export function bestSet(sets: readonly SetLog[]): SetLog | null {
  let best: SetLog | null = null;
  for (const set of sets) {
    if (set.kind !== "work" || set.deletedAt) continue;
    // جهاز المساعدة: الرقم الأقل أصعب، فلا معنى لـ«الأثقل»؛ نقارن بالتكرارات عند أقل مساعدة.
    if (set.loadType === "assisted") {
      if (!best || (set.weightG ?? 0) < (best.weightG ?? 0) || ((set.weightG ?? 0) === (best.weightG ?? 0) && (set.reps ?? 0) > (best.reps ?? 0))) best = set;
      continue;
    }
    if (!best || better(set, best)) best = set;
  }
  return best;
}

function SetText({ set, unit }: { set: SetLog; unit: Unit }) {
  const { t, locale } = useT();
  const parts: string[] = [];
  const weight = formatSetWeight(set, unit, { withUnit: true, locale });
  if (weight && (set.weightG ?? 0) > 0) parts.push(weight);
  if (set.reps !== null) parts.push(parts.length ? `× ${set.reps}` : t("exercise.history.reps", { n: set.reps }));
  if (set.durationSec !== null) parts.push(t("exercise.history.seconds", { n: set.durationSec }));
  if (set.distanceM !== null) parts.push(t("exercise.history.meters", { n: set.distanceM }));
  return <bdi className="tabular-nums">{parts.join(" ")}</bdi>;
}

/** «سجلي فيه»: آخر مرة، أفضل مجموعة، وآخر 5 جلسات من القاعدة المحلية. */
export function ExerciseHistory({ exerciseId }: { exerciseId: string }) {
  const { t, tn, date } = useT();
  const userId = useUserId();
  const unit = useUnit();
  const performances = useLastPerformances(userId, exerciseId, HISTORY_DEPTH);

  return (
    <section aria-labelledby="history-title" data-testid="exercise-history">
      <h2 id="history-title" className="mb-3 font-display text-xl font-bold">
        {t("exercise.history.title")}
      </h2>
      {performances === undefined ? (
        <SkeletonGroup className="flex flex-col gap-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-10" />
        </SkeletonGroup>
      ) : performances.length === 0 ? (
        <EmptyState
          headingLevel={3}
          icon={<History />}
          title={t("exercise.history.empty.title")}
          body={t("exercise.history.empty.body")}
          action={
            isRouteReady("body") ? (
              <ButtonLink href="/body" variant="secondary">
                {t("exercise.history.empty.action")}
              </ButtonLink>
            ) : undefined
          }
          className="rounded-xl border border-border py-8"
        />
      ) : (
        <HistoryBody performances={performances} unit={unit} date={date} tn={tn} />
      )}
    </section>
  );
}

function HistoryBody({
  performances,
  unit,
  date,
  tn,
}: {
  performances: NonNullable<ReturnType<typeof useLastPerformances>>;
  unit: Unit;
  date: ReturnType<typeof useT>["date"];
  tn: ReturnType<typeof useT>["tn"];
}) {
  const { t } = useT();
  const last = performances[0];
  const best = bestSet(performances.flatMap((p) => p.sets));
  const day = (iso: string) => date(new Date(iso), { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-sunken p-4">
          <dt className="text-sm text-muted">{t("exercise.history.last")}</dt>
          <dd className="mt-1 font-display text-xl font-bold" data-testid="history-last">
            {last.top ? <SetText set={last.top} unit={unit} /> : "–"}
          </dd>
          <dd className="text-xs text-muted">{day(last.performedAt)}</dd>
        </div>
        <div className="rounded-xl bg-accent-soft p-4">
          <dt className="text-sm text-accent-ink">{t("exercise.history.best")}</dt>
          <dd className="mt-1 font-display text-xl font-bold" data-testid="history-best">
            {best ? <SetText set={best} unit={unit} /> : "–"}
          </dd>
          {best && <dd className="text-xs text-muted">{day(best.performedAt)}</dd>}
        </div>
      </dl>
      <div>
        <h3 className="mb-1 text-sm font-bold text-muted">{t("exercise.history.recent")}</h3>
        <ol className="divide-y divide-border">
          {performances.slice(0, 5).map((p) => {
            const work = p.sets.filter((s) => s.kind === "work");
            return (
              <li key={p.sessionId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5" data-testid="history-session">
                <span className="text-sm font-medium">{day(p.performedAt)}</span>
                <span className="text-xs text-muted">{tn("exercise.history.sets", work.length)}</span>
                <span className="flex w-full flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted">
                  {work.map((s) => (
                    <SetText key={s.id} set={s} unit={unit} />
                  ))}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
