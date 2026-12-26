"use client";

import Link from "next/link";
import { CalendarCheck, ChevronLeft, ChevronRight, Dumbbell, Flame, History, Trophy } from "lucide-react";
import { useMemo } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink, Card, EmptyState, ProgressRing, Tag, cn } from "@/components/ui";
import { Stagger } from "@/components/ui/motion";
import { useText } from "@/components/workout/shared";
import type { MuscleVolume } from "@/lib/engine";
import { Num, useT } from "@/lib/i18n/react";
import { buildDeload, buildOverview, scheduledKinds, type PRItem, type VolumeView } from "@/lib/progress";
import { CoachLine, ProgressLoading, ProgressNav, Stat } from "./parts";
import { useFmt, useProgressData, type Fmt, type ProgressData } from "./use-progress-data";

const STATUS_KEY = { low: "progress.volume.low", ok: "progress.volume.ok", high: "progress.volume.high", untracked: "progress.volume.untracked" } as const;
const STATUS_TONE = { low: "info", ok: "success", high: "danger", untracked: "neutral" } as const;

/** أعمدة أفقية: عدد المجموعات لكل عضلة مقابل المدى الموصى به (الشريط الغاطس بين الحدين). */
export function VolumeBars({ volume, fmt, testId }: { volume: VolumeView; fmt: Fmt; testId?: string }) {
  const { t } = useT();
  const top = Math.max(volume.range.max * 1.15, ...volume.rows.map((r) => r.sets));
  const pct = (v: number) => `${Math.min(100, (v / top) * 100)}%`;
  return (
    <Stagger as="ul" className="flex flex-col gap-3" data-testid={testId}>
      {volume.rows.map((row: MuscleVolume) => (
        <li key={row.muscle} data-testid={`volume-${row.muscle}`} data-sets={row.sets} data-status={row.status}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-medium">{fmt.muscle(row.muscle)}</span>
            <span className="flex items-center gap-2">
              <Num value={row.sets} maxFraction={1} className="font-display text-lg font-bold" />
              <Tag tone={STATUS_TONE[row.status]}>{t(STATUS_KEY[row.status])}</Tag>
            </span>
          </div>
          <div className="relative mt-1 h-3 rounded-full bg-sunken" aria-hidden="true">
            <span className="absolute inset-y-0 rounded-full border border-border-strong" style={{ insetInlineStart: pct(row.range.min), width: `calc(${pct(row.range.max)} - ${pct(row.range.min)})` }} />
            <span className="bar-grow absolute inset-y-0 start-0 rounded-full bg-accent-graphic" style={{ width: pct(row.sets) }} />
          </div>
        </li>
      ))}
    </Stagger>
  );
}

export function PRList({ prs, fmt, testId }: { prs: readonly PRItem[]; fmt: Fmt; testId?: string }) {
  const { t } = useT();
  return (
    <ul className="flex flex-col divide-y divide-border" data-testid={testId}>
      {prs.map((item) => (
        <li key={item.setId} className="flex items-start gap-3 py-2.5" data-testid="pr-item" data-kind={item.pr.kind}>
          <Trophy className="mt-1 size-5 shrink-0 text-accent-ink" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{fmt.exercise(item.exerciseId)}</span>
            <span className="block text-muted">
              {fmt.reason(item.pr.reason)}
              {item.pr.estimated && <span className="ms-1.5 text-sm">({t("progress.estimated")})</span>}
            </span>
          </span>
          <span className="shrink-0 text-sm text-muted">{fmt.day(item.date)}</span>
        </li>
      ))}
    </ul>
  );
}

function PhaseCard({ data, fmt }: { data: ProgressData; fmt: Fmt }) {
  const { t, dir } = useT();
  const text = useText();
  const Arrow = dir === "rtl" ? ChevronLeft : ChevronRight;
  const { active, plan } = data;

  const deload = useMemo(() => {
    if (!active || !plan) return null;
    const deloadWeekIndexes = active.program.phases.filter((p) => p.deload).flatMap((p) => Array.from({ length: p.weekTo - p.weekFrom + 1 }, (_, i) => p.weekFrom - 1 + i));
    return buildDeload({ today: data.today, frame: data.frame, deloadWeekIndexes, sessions: data.sessions, sets: data.sets, readinessLogs: data.readinessLogs, toLocalDate: data.toLocalDate, bodyWeightG: data.bodyWeightG });
  }, [active, plan, data]);

  if (!active || !plan) return null;
  const { now } = plan;
  const phase = plan.plan.phase;
  const tests = scheduledKinds(plan.plan.tests);
  return (
    <Card title={t("progress.phase.title")} data-testid="phase-card" trailing={plan.plan.isDeload ? <Tag tone="accent">{t("progress.phase.deloadWeek")}</Tag> : undefined}>
      <p className="text-muted">{text(active.program.title)}</p>
      {now.status === "not_started" ? (
        <p className="mt-2" data-testid="phase-not-started">
          {t("progress.phase.notStarted", { date: fmt.dayLong(active.record.startedOn ?? data.today) })}
        </p>
      ) : (
        <>
          <p className="mt-1 font-display text-2xl font-extrabold" data-testid="phase-week" data-week={now.week}>
            {t("progress.phase.week", { week: now.week, total: now.totalWeeks })}
          </p>
          {now.status === "finished" && <p className="text-muted">{t("progress.phase.finished")}</p>}
          {phase && (
            <p className="mt-1" data-testid="phase-name">
              <span className="font-bold">{text(phase.name)}</span>
              {text(phase.intent) && <span className="text-muted"> · {text(phase.intent)}</span>}
            </p>
          )}
          {tests.length > 0 && (
            <Link href="/progress/tests" className="mt-3 flex min-h-touch items-center justify-between gap-3 rounded-lg border border-border-strong px-4 font-medium transition-ui hover:bg-sunken" data-testid="phase-tests-link">
              <span>{t("progress.phase.testsThisWeek")}</span>
              <Arrow className="size-5 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          )}
          <div className="mt-3" data-testid="deload" data-due={deload?.decision.due ? "1" : "0"} data-weeks={deload?.weeksSinceDeload ?? 0}>
            <h3 className="mb-1.5 font-display font-bold">{t("progress.deload.title")}</h3>
            {plan.plan.isDeload ? (
              <CoachLine tone="accent" testId="deload-reason">
                {t("progress.deload.programmed")}
              </CoachLine>
            ) : deload && deload.weeksSinceDeload > 0 ? (
              <>
                <CoachLine tone={deload.decision.due ? "accent" : "neutral"} testId="deload-reason">
                  {fmt.reason(deload.decision.reason)}
                </CoachLine>
                <p className="mt-1.5 text-sm text-muted">{t(deload.decision.due ? "progress.deload.manual" : "progress.deload.basis", { weeks: deload.weeksSinceDeload })}</p>
              </>
            ) : (
              <p className="text-muted" data-testid="deload-empty">
                {t("progress.deload.empty")}
              </p>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

export function OverviewScreen() {
  const data = useProgressData();
  return (
    <div className="mx-auto max-w-5xl" data-testid="progress">
      <OverviewHeader />
      <ProgressNav />
      {data === undefined ? <ProgressLoading /> : <OverviewBody data={data} />}
    </div>
  );
}

function OverviewHeader() {
  const { t } = useT();
  return <PageHeader title={t("progress.title")} />;
}

function OverviewBody({ data }: { data: ProgressData }) {
  const { t, tn } = useT();
  const fmt = useFmt(data.unit, data.library);
  const overview = useMemo(
    () => buildOverview({ today: data.today, frame: data.frame, sessions: data.sessions, sets: data.sets, exercises: data.exercises, level: data.level, toLocalDate: data.toLocalDate, bodyWeightG: data.bodyWeightG }),
    [data],
  );

  if (!data.active && !overview.hasData) {
    return (
      <div data-testid="progress-empty">
        <EmptyState icon={<Dumbbell />} title={t("progress.empty.title")} body={t("progress.empty.body")} action={<ButtonLink href="/">{t("progress.empty.action")}</ButtonLink>} />
      </div>
    );
  }

  const { week, streak, volume } = overview;
  const ratio = week.planned > 0 ? Math.min(1, week.done / week.planned) : 0;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start" data-testid="overview">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t("progress.week.title")} data-testid="week-card">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            {week.planned > 0 && (
              <ProgressRing value={ratio} label={t("progress.week.ring")} size={6.5}>
                <CalendarCheck className="size-7 text-muted" aria-hidden="true" />
              </ProgressRing>
            )}
            <Stat
              label={t("progress.week.sessions")}
              testId="week-sessions"
              sub={week.planned > 0 ? (week.remaining > 0 ? t("progress.week.remaining", { n: week.remaining }) : t("progress.week.complete")) : t("progress.week.noPlan")}
            >
              <span data-done={week.done} data-planned={week.planned}>
                <Num value={week.done} />
                {week.planned > 0 && (
                  <span className="text-xl font-bold text-muted">
                    {" "}
                    / <Num value={week.planned} />
                  </span>
                )}
              </span>
            </Stat>
            <Stat label={t("progress.week.sets")} testId="week-sets">
              <Num value={volume.totalSets} />
            </Stat>
          </div>
          <p className="mt-3 text-sm text-muted">{t("progress.week.range", { from: fmt.day(week.start), to: fmt.day(week.end) })}</p>
        </Card>

        <Card title={t("progress.streak.title")} data-testid="streak-card">
          {streak ? (
            <>
              <div className="flex flex-wrap gap-x-8 gap-y-4">
                <Stat label={t("progress.streak.current")} testId="streak-current" sub={t("progress.streak.best", { n: streak.best })}>
                  <span className="inline-flex items-center gap-2" data-value={streak.current}>
                    <Flame className={cn("size-7", streak.current > 0 ? "text-accent-ink" : "text-subtle")} aria-hidden="true" />
                    <Num value={streak.current} />
                  </span>
                </Stat>
                <Stat label={t("progress.adherence.title")} testId="adherence" sub={overview.adherence === null ? t("progress.adherence.pending") : tn("progress.weeksCounted", overview.completedWeeks)}>
                  {overview.adherence === null ? (
                    <span className="text-muted">–</span>
                  ) : (
                    <span data-value={Math.round(overview.adherence * 100)}>
                      <Num value={Math.round(overview.adherence * 100)} />
                      <span className="text-xl font-bold text-muted">%</span>
                    </span>
                  )}
                </Stat>
              </div>
              <p className="mt-3 text-sm text-muted">{t("progress.streak.rule")}</p>
            </>
          ) : (
            <p className="text-muted" data-testid="streak-empty">
              {t("progress.streak.noPlan")}
            </p>
          )}
        </Card>

        <Card title={t("progress.volume.title")} data-testid="volume-card">
          {volume.rows.length === 0 ? (
            <p className="text-muted" data-testid="volume-empty">
              {t("progress.volume.empty")}
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">{t("progress.volume.rangeNote", { min: volume.range.min, max: volume.range.max })}</p>
              <VolumeBars volume={volume} fmt={fmt} testId="volume-bars" />
              {volume.flags.length > 0 && (
                <div className="mt-4 flex flex-col gap-2" data-testid="volume-reasons">
                  <p className="text-sm text-muted">{t("progress.volume.inProgress")}</p>
                  {volume.flags.slice(0, 3).map((f) => (
                    <CoachLine key={f.muscle} tone={f.status === "high" ? "danger" : "neutral"} testId="volume-reason">
                      {fmt.reason(f.reason)}
                    </CoachLine>
                  ))}
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <PhaseCard data={data} fmt={fmt} />
        <Card title={t("progress.prs.title")} data-testid="prs-card" trailing={overview.prTotal > 0 ? <Tag tone="neutral">{t("progress.prs.total", { n: overview.prTotal })}</Tag> : undefined}>
          {overview.prs.length === 0 ? (
            <p className="text-muted" data-testid="prs-empty">
              {t("progress.prs.empty")}
            </p>
          ) : (
            <PRList prs={overview.prs} fmt={fmt} testId="prs-list" />
          )}
        </Card>
        <ButtonLink href="/history" variant="secondary" iconStart={<History />} data-testid="to-history">
          {t("progress.toHistory")}
        </ButtonLink>
      </div>
    </div>
  );
}
