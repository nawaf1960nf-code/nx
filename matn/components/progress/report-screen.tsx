"use client";

import { ChevronLeft, ChevronRight, ClipboardList, Copy, Share2 } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Card, EmptyState, IconButton, Tag, useToast } from "@/components/ui";
import type { ExerciseChange } from "@/lib/engine";
import { Num, useT } from "@/lib/i18n/react";
import { buildWeeklyReport, reportRange, type WeeklyReportView } from "@/lib/progress";
import { PRList, VolumeBars } from "./overview-screen";
import { CoachLine, Delta, ProgressLoading, ProgressNav, Stat } from "./parts";
import { useFmt, useProgressData, type Fmt, type ProgressData } from "./use-progress-data";

type ShareMode = "share" | "copy" | "none";

const noop = () => () => {};
function detectShare(): ShareMode {
  if (typeof navigator.share === "function") return "share";
  if (typeof navigator.clipboard?.writeText === "function") return "copy";
  return "none";
}

/** المشاركة تظهر فقط حيث يدعمها المتصفح؛ وإلا نسخ، وإلا لا شيء. */
function useShareMode(): ShareMode {
  return useSyncExternalStore<ShareMode>(noop, detectShare, () => "none");
}

function ChangeList({ title, tone, changes, fmt, testId }: { title: string; tone: "success" | "neutral" | "danger"; changes: readonly ExerciseChange[]; fmt: Fmt; testId: string }) {
  const { num } = useT();
  if (changes.length === 0) return null;
  return (
    <div data-testid={testId} data-count={changes.length}>
      <h3 className="mb-1 flex items-center gap-2 font-display font-bold">
        {title}
        <Tag tone={tone}>
          <Num value={changes.length} />
        </Tag>
      </h3>
      <ul className="flex flex-col">
        {changes.map((c) => (
          <li key={c.contextKey} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1" data-testid="change-row" data-exercise={c.exerciseId} data-pct={Math.round(c.change * 1000) / 10}>
            <span className="min-w-0">{fmt.exercise(c.exerciseId)}</span>
            <Delta text={`${num(c.change * 100, { maxFraction: 1, signed: true })}%`} className="shrink-0 font-display font-bold" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReportScreen() {
  const { t } = useT();
  const data = useProgressData();
  return (
    <div className="mx-auto max-w-5xl" data-testid="progress-report">
      <PageHeader title={t("progress.report.title")} />
      <ProgressNav />
      {data === undefined ? <ProgressLoading /> : <ReportBody data={data} />}
    </div>
  );
}

function ReportBody({ data }: { data: ProgressData }) {
  const { t, num, dir } = useT();
  const toast = useToast();
  const fmt = useFmt(data.unit, data.library);
  const shareMode = useShareMode();
  const input = useMemo(
    () => ({ today: data.today, frame: data.frame, sessions: data.sessions, sets: data.sets, exercises: data.exercises, level: data.level, readinessLogs: data.readinessLogs, bodyMetrics: data.bodyMetrics, toLocalDate: data.toLocalDate, bodyWeightG: data.bodyWeightG }),
    [data],
  );
  const range = useMemo(() => reportRange(input), [input]);
  const [picked, setPicked] = useState<number | null>(null);
  // الافتراضي آخر أسبوع مكتمل إن وُجد (التقرير عن أسبوع مضى)، وإلا الأسبوع الجاري.
  const fallback = range.max > range.min ? range.max - 1 : range.max;
  const index = Math.min(range.max, Math.max(range.min, picked ?? fallback));
  const report = useMemo(() => buildWeeklyReport(input, index), [input, index]);

  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const programWeeks = data.active?.program.weeks ?? 0;
  const inProgram = data.active !== null && index >= 0 && index < programWeeks;
  const weekTitle = inProgram ? t("progress.report.weekN", { n: index + 1 }) : t("progress.report.weekOf");
  const rangeText = t("progress.week.range", { from: fmt.day(report.start), to: fmt.day(report.end) });

  const shareText = (r: WeeklyReportView): string => {
    const lines = [`${t("progress.report.shareTitle")} — ${weekTitle} (${rangeText})`];
    lines.push(r.planned > 0 ? t("progress.report.share.sessionsPlan", { done: r.done, planned: r.planned }) : t("progress.report.share.sessions", { done: r.done }));
    lines.push(t("progress.report.share.sets", { n: r.volume.totalSets }));
    if (r.prs.length > 0) lines.push(t("progress.report.share.prs", { n: r.prs.length }));
    if (r.readiness) lines.push(t("progress.report.share.readiness", { score: num(r.readiness.score, { maxFraction: 1 }) }));
    if (r.bodyWeight) lines.push(t("progress.report.share.weight", { change: num(fmt.bodyWeightValue(Math.abs(r.bodyWeight.changeG)) * Math.sign(r.bodyWeight.changeG), { maxFraction: 1, signed: true }), unit: fmt.unitLabel }));
    lines.push(fmt.reason(r.engine.focus.reason));
    // علامات العزل الاتجاهي مفيدة داخل الصفحة فقط؛ النص المنسوخ يذهب نظيفًا.
    return lines.join("\n").replace(/[\u2066-\u2069]/g, "");
  };

  const share = async () => {
    const text = shareText(report);
    try {
      if (shareMode === "share") await navigator.share({ title: t("progress.report.shareTitle"), text });
      else {
        await navigator.clipboard.writeText(text);
        toast.show({ tone: "success", message: t("progress.report.copied") });
      }
    } catch (error) {
      // إلغاء ورقة المشاركة ليس خطأ.
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.show({ tone: "danger", message: t("progress.report.shareError") });
    }
  };

  if (range.min === range.max && !report.hasData) {
    return (
      <div data-testid="report-empty">
        <EmptyState icon={<ClipboardList />} title={t("progress.report.empty.title")} body={t("progress.report.empty.body")} />
      </div>
    );
  }

  const { engine } = report;
  return (
    <div data-testid="report" data-index={index}>
      <div className="mb-4 flex items-center gap-2" data-testid="report-picker">
        {index > range.min ? <IconButton label={t("progress.report.prev")} icon={<Prev />} onClick={() => setPicked(index - 1)} data-testid="report-prev" /> : <span className="size-touch shrink-0" aria-hidden="true" />}
        <div className="min-w-0 flex-1 text-center" aria-live="polite">
          <p className="font-display text-xl font-bold" data-testid="report-week">
            {weekTitle}
            {report.isCurrent && <span className="ms-2 text-base font-medium text-muted">({t("progress.report.current")})</span>}
          </p>
          <p className="text-sm text-muted">{rangeText}</p>
        </div>
        {index < range.max ? <IconButton label={t("progress.report.next")} icon={<Next />} onClick={() => setPicked(index + 1)} data-testid="report-next" /> : <span className="size-touch shrink-0" aria-hidden="true" />}
      </div>

      {!report.hasData ? (
        <p className="rounded-xl border border-border bg-surface p-5 text-muted" data-testid="report-week-empty">
          {t("progress.report.weekEmpty")}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
            <Card title={t("progress.report.coach")} data-testid="report-coach">
              <CoachLine tone="accent" testId="report-focus">
                {fmt.reason(engine.focus.reason)}
              </CoachLine>
              {report.isCurrent && <p className="mt-2 text-sm text-muted">{t("progress.report.currentNote")}</p>}
              <div className="mt-4 flex flex-col gap-4">
                <ChangeList title={t("progress.report.improved")} tone="success" changes={engine.improved} fmt={fmt} testId="report-improved" />
                <ChangeList title={t("progress.report.stalled")} tone="neutral" changes={engine.stalled} fmt={fmt} testId="report-stalled" />
                <ChangeList title={t("progress.report.declined")} tone="danger" changes={engine.declined} fmt={fmt} testId="report-declined" />
                {engine.improved.length + engine.stalled.length + engine.declined.length === 0 && (
                  <p className="text-muted" data-testid="report-nochanges">
                    {t("progress.report.noChanges")}
                  </p>
                )}
              </div>
            </Card>

            <Card title={t("progress.report.attendance")} data-testid="report-attendance">
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Stat label={t("progress.report.done")} testId="report-done">
                  <span data-value={report.done}>
                    <Num value={report.done} />
                    {report.planned > 0 && (
                      <span className="text-xl font-bold text-muted">
                        {" "}
                        / <Num value={report.planned} />
                      </span>
                    )}
                  </span>
                </Stat>
                {report.planned > 0 && (
                  <Stat label={t(report.isCurrent ? "progress.report.remaining" : "progress.report.missed")} testId="report-missed">
                    <span data-value={report.missed}>
                      <Num value={report.missed} />
                    </span>
                  </Stat>
                )}
                <Stat label={t("progress.week.sets")} testId="report-sets">
                  <span data-value={report.volume.totalSets}>
                    <Num value={report.volume.totalSets} />
                  </span>
                </Stat>
              </div>
              {report.sessions.length > 0 && (
                <ul className="mt-3 flex flex-col divide-y divide-border" data-testid="report-sessions">
                  {report.sessions.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                      <span className="min-w-0 font-medium">{s.title}</span>
                      <span className="shrink-0 text-sm text-muted">{fmt.dayLong(s.date)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title={t("progress.report.volume")} data-testid="report-volume">
              {report.volume.rows.length === 0 ? (
                <p className="text-muted">{t("progress.volume.empty")}</p>
              ) : (
                <>
                  <p className="mb-3 text-sm text-muted">{t("progress.volume.rangeNote", { min: report.volume.range.min, max: report.volume.range.max })}</p>
                  <VolumeBars volume={report.volume} fmt={fmt} testId="report-volume-bars" />
                </>
              )}
            </Card>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Card title={t("progress.prs.title")} data-testid="report-prs" data-count={report.prs.length}>
              {report.prs.length === 0 ? <p className="text-muted">{t("progress.report.noPrs")}</p> : <PRList prs={report.prs} fmt={fmt} testId="report-prs-list" />}
            </Card>

            <Card title={t("progress.report.readiness")} data-testid="report-readiness">
              {report.readiness ? (
                <>
                  <Stat label={t("progress.report.readinessAvg")} testId="report-readiness-score" sub={t("progress.report.readinessDays", { n: report.readiness.days })}>
                    <span data-value={report.readiness.score}>
                      <Num value={report.readiness.score} maxFraction={1} />
                      <span className="text-xl font-bold text-muted">
                        {" "}
                        / <Num value={9} />
                      </span>
                    </span>
                  </Stat>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    {(["sleep", "fatigue", "soreness"] as const).map((k) => (
                      <div key={k} className="rounded-lg bg-sunken p-2">
                        <dt className="text-sm text-muted">{t(`progress.report.readiness.${k}`)}</dt>
                        <dd className="font-display text-lg font-bold">
                          <Num value={report.readiness ? report.readiness[k] : 0} maxFraction={1} />
                          <span className="text-sm font-medium text-muted">
                            {" "}
                            / <Num value={3} />
                          </span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className="text-muted" data-testid="report-readiness-empty">
                  {t("progress.report.readinessEmpty")}
                </p>
              )}
            </Card>

            <Card title={t("progress.report.weight")} data-testid="report-weight">
              {report.bodyWeight ? (
                <Stat label={t("progress.report.weightChange")} testId="report-weight-change" sub={t("progress.report.weightFromTo", { from: fmt.bodyWeight(report.bodyWeight.startG), to: fmt.bodyWeight(report.bodyWeight.endG), unit: fmt.unitLabel })}>
                  <span data-grams={report.bodyWeight.changeG}>
                    <Delta text={num(fmt.bodyWeightValue(Math.abs(report.bodyWeight.changeG)) * Math.sign(report.bodyWeight.changeG), { maxFraction: 1, signed: true })} />
                    <span className="ms-1.5 text-xl font-bold text-muted">{fmt.unitLabel}</span>
                  </span>
                </Stat>
              ) : (
                <p className="text-muted" data-testid="report-weight-empty">
                  {t("progress.report.weightEmpty")}
                </p>
              )}
            </Card>

            {shareMode !== "none" && (
              <Button variant="secondary" size="lg" iconStart={shareMode === "share" ? <Share2 /> : <Copy />} onClick={() => void share()} data-testid="report-share" data-mode={shareMode}>
                {t(shareMode === "share" ? "progress.report.share" : "progress.report.copy")}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
