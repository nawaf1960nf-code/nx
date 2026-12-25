"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { LineChart as LineChartIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink, Card, EmptyState, Tag } from "@/components/ui";
import { SetValue } from "@/components/workout/shared";
import { getRepo } from "@/lib/db";
import type { SetLog } from "@/lib/domain/types";
import { estimate1RMForSet, PLATEAU_WEEKS } from "@/lib/engine";
import { Num, useT } from "@/lib/i18n/react";
import { buildExerciseProgress, buildVolume, inferPrescription, listExerciseContexts, plateauFor, setsInRange, trainingSets, weekEndOf, weekIndexOf, weekStartOf, type ExerciseContext, type ExerciseProgress, type Prescription, type TrendMetric } from "@/lib/progress";
import { loadSettingsFor, workoutPrefs } from "@/lib/workout/entry";
import { formatClock } from "@/lib/workout/timer";
import { LineChart } from "./chart";
import { CoachLine, Delta, ProgressLoading, ProgressNav, Stat } from "./parts";
import { useFmt, useProgressData, type Fmt, type ProgressData } from "./use-progress-data";

const METRIC_KEY: Record<TrendMetric, "progress.metric.e1rm" | "progress.metric.weight" | "progress.metric.reps" | "progress.metric.duration" | "progress.metric.distance"> = {
  e1rm: "progress.metric.e1rm",
  weight: "progress.metric.weight",
  reps: "progress.metric.reps",
  duration: "progress.metric.duration",
  distance: "progress.metric.distance",
};

function useMetricText(metric: TrendMetric, fmt: Fmt): (value: number) => string {
  const { t, num } = useT();
  return (value: number) => {
    // التقديري يُعرض بخانة عشرية كما حُسب؛ تقريبه لخطوة الأوزان يغيّر الرقم.
    if (metric === "e1rm") return `${fmt.bodyWeight(value)} ${fmt.unitLabel}`;
    if (metric === "weight") return `${fmt.weight(value)} ${fmt.unitLabel}`;
    if (metric === "duration") return formatClock(value);
    if (metric === "distance") return `${num(value)} ${t("progress.unit.m")}`;
    return num(value);
  };
}

/** وصفة التمرين من البرنامج النشط (هذا الأسبوع) وبدائله، أو تقريب من آخر جلسة. */
function prescriptionFor(data: ProgressData, progress: ExerciseProgress): { prescription: Prescription; alternativeIds: string[] } {
  const id = progress.context.exerciseId;
  for (const d of data.plan?.plan.days ?? []) {
    for (const block of d.day?.blocks ?? []) {
      for (const item of block.items) {
        if (item.exerciseId !== id) continue;
        const alternativeIds = [...new Set([...(item.alternatives ?? []).map((a) => a.exerciseId), ...item.alternativeIds])];
        return { prescription: { target: item.target, sets: item.sets, source: "program" }, alternativeIds };
      }
    }
  }
  const last = progress.points[progress.points.length - 1]?.sets ?? [];
  return { prescription: inferPrescription(last), alternativeIds: [...(data.library?.get(id)?.alternativeIds ?? [])] };
}

function Detail({ data, context, fmt }: { data: ProgressData; context: ExerciseContext; fmt: Fmt }) {
  const { t, tn, num } = useT();
  const progress = useMemo(() => buildExerciseProgress(data.sets, context, data.toLocalDate, { bodyWeightG: data.bodyWeightG }), [data, context]);
  const metricText = useMetricText(progress.metric, fmt);
  const plateau = useMemo(() => {
    const { prescription, alternativeIds } = prescriptionFor(data, progress);
    const index = weekIndexOf(data.frame, data.today);
    const weekSets = setsInRange(trainingSets(data.sets), weekStartOf(data.frame, index), weekEndOf(data.frame, index), data.toLocalDate);
    const primary = data.library?.get(context.exerciseId)?.primary ?? [];
    const muscleVolumeHigh = buildVolume(weekSets, data.exercises, data.level).rows.some((r) => r.status === "high" && primary.includes(r.muscle));
    const settings = loadSettingsFor(context.loadType, data.unit, workoutPrefs(data.settings).increments[context.exerciseId]);
    return { result: plateauFor(progress, { prescription, alternativeIds, muscleVolumeHigh, settings }), prescription };
  }, [data, progress, context]);

  const chartPoints = progress.points.filter((p) => p.value !== null).map((p) => ({ date: p.date, value: p.value as number }));
  const latest = chartPoints[chartPoints.length - 1];
  const e1rmOf = (s: SetLog) => estimate1RMForSet(s, data.bodyWeightG)?.valueG ?? null;
  const sessionBest = (sets: SetLog[]) => sets.reduce<number | null>((best, s) => { const v = e1rmOf(s); return v !== null && (best === null || v > best) ? v : best; }, null);
  const estimated = progress.metric === "e1rm";
  const { best } = progress;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start" data-testid="exercise-detail" data-exercise={context.exerciseId} data-metric={progress.metric}>
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t(METRIC_KEY[progress.metric])} data-testid="trend-card">
          {estimated && (
            <div className="mb-2">
              <Tag tone="neutral">{t("progress.estimated")}</Tag>
            </div>
          )}
          {latest ? (
            <>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Stat label={t("progress.exercise.latest")} testId="trend-latest">
                  {progress.metric === "e1rm" || progress.metric === "weight" ? (
                    <>
                      <Delta text={progress.metric === "e1rm" ? fmt.bodyWeight(latest.value) : fmt.weight(latest.value)} />
                      <span className="ms-1.5 text-xl font-bold text-muted">{fmt.unitLabel}</span>
                    </>
                  ) : (
                    <Delta text={metricText(latest.value)} />
                  )}
                </Stat>
                {progress.change && (
                  <Stat label={t("progress.exercise.sinceFirst")} testId="trend-change">
                    <span data-value={Math.round(progress.change.ratio * 1000) / 10}>
                      <Num value={progress.change.ratio * 100} maxFraction={1} signed />
                      <span className="text-xl font-bold text-muted">%</span>
                    </span>
                  </Stat>
                )}
                <Stat label={t("progress.exercise.sessions")} testId="trend-sessions">
                  <Num value={progress.points.length} />
                </Stat>
              </div>
              {chartPoints.length >= 2 ? (
                <LineChart
                  className="mt-3"
                  testId="trend-chart"
                  title={t("progress.exercise.chartTitle", { name: fmt.exercise(context.exerciseId) })}
                  description={t("progress.exercise.chartDesc", { n: chartPoints.length, first: metricText(chartPoints[0].value), last: metricText(latest.value) })}
                  line={chartPoints}
                  lineLabel={t(METRIC_KEY[progress.metric])}
                  formatValue={(v) => (progress.metric === "e1rm" ? fmt.bodyWeight(v) : progress.metric === "weight" ? fmt.weight(v) : metricText(v))}
                  formatDate={fmt.day}
                  dateHeader={t("progress.col.date")}
                />
              ) : (
                <p className="mt-3 text-muted" data-testid="trend-one">
                  {t("progress.exercise.onePoint")}
                </p>
              )}
              {estimated && <p className="mt-2 text-sm text-muted">{t("progress.exercise.e1rmNote")}</p>}
            </>
          ) : (
            <p className="text-muted" data-testid="trend-none">
              {t("progress.exercise.noMetric")}
            </p>
          )}
          {context.machineBound && <p className="mt-2 text-sm text-muted" data-testid="machine-note">{context.machineLabel ? t("progress.exercise.machineNamed", { name: context.machineLabel }) : t("progress.exercise.machineNote")}</p>}
        </Card>

        <Card title={t("progress.exercise.recent")} data-testid="recent-card">
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full border-collapse text-start" data-testid="recent-table">
              <thead>
                <tr className="border-b border-border text-sm text-muted">
                  <th scope="col" className="py-2 pe-3 text-start font-medium">{t("progress.col.date")}</th>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">{t("progress.col.sets")}</th>
                  {estimated && <th scope="col" className="py-2 text-end font-medium">{t("progress.col.e1rm")}</th>}
                </tr>
              </thead>
              <tbody>
                {progress.recent.map((p) => {
                  const b = sessionBest(p.sets);
                  return (
                    <tr key={p.sessionId} className="border-b border-border align-top last:border-0" data-testid="recent-row">
                      <th scope="row" className="whitespace-nowrap py-2.5 pe-3 text-start font-medium">{fmt.day(p.date)}</th>
                      <td className="py-2.5 pe-3">
                        <ul className="flex flex-wrap gap-x-3 gap-y-1">
                          {p.sets.map((s) => (
                            <li key={s.id} className="font-display font-bold">
                              <SetValue set={s} unit={data.unit} withUnit={false} />
                            </li>
                          ))}
                        </ul>
                      </td>
                      {estimated && (
                        <td className="whitespace-nowrap py-2.5 text-end font-display font-bold" data-testid="recent-e1rm">
                          {b !== null ? <Delta text={fmt.bodyWeight(b)} /> : <span className="text-muted">–</span>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-muted">{t("progress.exercise.unitNote", { unit: fmt.unitLabel })}</p>
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t("progress.exercise.best")} data-testid="best-card">
          <dl className="flex flex-col divide-y divide-border">
            {best.heaviest && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5" data-testid="best-heaviest">
                <dt className="text-muted">{t(context.loadType === "assisted" ? "progress.best.leastAssist" : "progress.best.heaviest")}</dt>
                <dd className="text-end">
                  <SetValue set={best.heaviest.set} unit={data.unit} className="font-display text-xl font-extrabold" />
                  <span className="block text-sm text-muted">{fmt.day(best.heaviest.date)}</span>
                </dd>
              </div>
            )}
            {best.e1rm && best.e1rm.e1rmG !== undefined && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5" data-testid="best-e1rm">
                <dt className="text-muted">
                  {t("progress.best.e1rm")} <span className="text-sm">({t("progress.estimated")})</span>
                </dt>
                <dd className="text-end">
                  <span className="font-display text-xl font-extrabold">
                    <Delta text={fmt.bodyWeight(best.e1rm.e1rmG)} />
                    <span className="ms-1 text-sm font-medium text-muted">{fmt.unitLabel}</span>
                  </span>
                  <span className="block text-sm text-muted">
                    {t("progress.best.from")} <SetValue set={best.e1rm.set} unit={data.unit} withUnit={false} /> · {fmt.day(best.e1rm.date)}
                  </span>
                </dd>
              </div>
            )}
            {best.mostReps && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2.5" data-testid="best-reps">
                <dt className="text-muted">{t("progress.best.mostReps")}</dt>
                <dd className="text-end">
                  <SetValue set={best.mostReps.set} unit={data.unit} className="font-display text-xl font-extrabold" />
                  <span className="block text-sm text-muted">{fmt.day(best.mostReps.date)}</span>
                </dd>
              </div>
            )}
            {!best.heaviest && !best.mostReps && (
              <div className="py-2.5 text-muted">{t("progress.best.none")}</div>
            )}
          </dl>
        </Card>

        <Card title={t("progress.plateau.title")} data-testid="plateau-card" data-state={progress.weeklyBest.length < PLATEAU_WEEKS ? "pending" : plateau.result.plateau ? "plateau" : "moving"}>
          {progress.weeklyBest.length < PLATEAU_WEEKS ? (
            <p className="text-muted" data-testid="plateau-pending">
              {t("progress.plateau.pending", { have: progress.weeklyBest.length, need: PLATEAU_WEEKS })}
            </p>
          ) : plateau.result.plateau && plateau.result.reason ? (
            <>
              <CoachLine tone="accent" testId="plateau-reason">
                {fmt.reason(plateau.result.reason)}
              </CoachLine>
              <p className="mt-2 text-sm text-muted">{t(plateau.prescription.source === "program" ? "progress.plateau.manual" : "progress.plateau.manualInferred")}</p>
            </>
          ) : (
            <CoachLine tone="success" testId="plateau-moving">
              {t("progress.plateau.moving", { weeks: PLATEAU_WEEKS })}
            </CoachLine>
          )}
          <p className="mt-2 text-sm text-muted">{tn("progress.weeksTrained", progress.weeklyBest.length)}</p>
          <span className="sr-only">{num(progress.weeklyBest.length)}</span>
        </Card>
      </div>
    </div>
  );
}

export function ExerciseScreen() {
  const { t } = useT();
  const data = useProgressData();
  return (
    <div className="mx-auto max-w-5xl" data-testid="progress-exercise">
      <PageHeader title={t("progress.exercise.title")} />
      <ProgressNav />
      {data === undefined ? <ProgressLoading /> : <ExerciseBody data={data} />}
    </div>
  );
}

function ExerciseBody({ data }: { data: ProgressData }) {
  const { t } = useT();
  const fmt = useFmt(data.unit, data.library);
  const selectId = useId();
  const gyms = useLiveQuery(() => getRepo().listRecords("gyms", data.userId), [data.userId], undefined);
  const contexts = useMemo(() => listExerciseContexts(data.sets), [data.sets]);
  const [picked, setPicked] = useState<string | null>(null);
  const current = contexts.find((c) => c.key === picked) ?? contexts[0];

  if (!current) {
    return (
      <div data-testid="exercise-empty">
        <EmptyState icon={<LineChartIcon />} title={t("progress.exercise.empty.title")} body={t("progress.exercise.empty.body")} action={<ButtonLink href="/">{t("progress.empty.action")}</ButtonLink>} />
      </div>
    );
  }

  const duplicates = new Set(contexts.filter((c, _, all) => all.filter((o) => o.exerciseId === c.exerciseId).length > 1).map((c) => c.key));
  const label = (c: ExerciseContext) => {
    const name = fmt.exercise(c.exerciseId);
    if (!duplicates.has(c.key)) return name;
    const gym = c.gymId ? gyms?.find((g) => g.id === c.gymId)?.name : null;
    const parts = [c.machineLabel, gym].filter(Boolean).join(" · ");
    return `${name} — ${parts || t("progress.exercise.machineUnnamed")}`;
  };

  return (
    <>
      <div className="mb-4 flex flex-col gap-1.5">
        <label htmlFor={selectId} className="text-sm font-medium">
          {t("progress.exercise.pick")}
        </label>
        <select
          id={selectId}
          value={current.key}
          onChange={(e) => setPicked(e.target.value)}
          data-testid="exercise-select"
          className="min-h-touch-lg w-full max-w-xl rounded-md border border-border-strong bg-surface px-4 text-base text-fg transition-ui hover:border-fg"
        >
          {contexts.map((c) => (
            <option key={c.key} value={c.key}>
              {label(c)}
            </option>
          ))}
        </select>
      </div>
      <Detail key={current.key} data={data} context={current} fmt={fmt} />
    </>
  );
}
