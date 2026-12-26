"use client";

import Link from "next/link";
import { Footprints, Plus, Timer, Trash2, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Card, EmptyState, IconButton, SegmentedControl, Skeleton, Tag, buttonClasses, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { deleteRun, PB_DISTANCES_M, personalBests, runTestSeconds, savedAsTest, saveRunAsTest, undoDeleteRun, weeklyTotals, type CardioActivity, type CardioEntry } from "@/lib/run";
import { dateForDisplay } from "@/lib/workout/dates";
import { formatClock } from "@/lib/workout/timer";
import { LiveRunPanel } from "./live-run";
import { ACTIVITY_LABEL, PB_LABEL, RunSaveSheet, type LiveResult } from "./run-save-sheet";
import { useRunData, useRunFmt, type RunData, type RunFmt } from "./use-run-data";

type Filter = "all" | CardioActivity;
const PRESCRIPTION: Record<"incline_walk" | "run_walk" | "continuous_run", MessageKey> = {
  incline_walk: "run.program.incline_walk",
  run_walk: "run.program.run_walk",
  continuous_run: "run.program.continuous_run",
};

function ProgramCard({ data }: { data: RunData }) {
  const { t, pick, date } = useT();
  const a = data.aerobic;
  if (!a && !data.testDue) return null;
  const p = a?.prescription;
  return (
    <Card title={t("run.program.title")} tone="sunken" data-testid="run-program">
      {a && p && (
        <div data-testid="run-program-day" data-done={a.done}>
          <p className="font-medium">
            {pick(a.dayName)} · {date(dateForDisplay(a.date), { weekday: "long" })}
          </p>
          <p className="mt-0.5 text-muted">
            {p.mode === "run_walk"
              ? t(PRESCRIPTION.run_walk, { run: formatClock(p.runSec), walk: formatClock(p.walkSec), min: p.repeats.min, max: p.repeats.max })
              : t(PRESCRIPTION[p.mode], { min: p.minutes.min, max: p.minutes.max })}
          </p>
          <p className="mt-1 text-sm text-muted">{t(a.done ? "run.program.done" : "run.program.hint")}</p>
        </div>
      )}
      {data.testDue && (
        <p className={a ? "mt-3 border-t border-border pt-3" : undefined} data-testid="run-test-due">
          {t("run.program.testDue")}
        </p>
      )}
    </Card>
  );
}

function Bests({ data }: { data: RunData }) {
  const { t, date } = useT();
  const bests = useMemo(() => personalBests(data.entries), [data.entries]);
  return (
    <Card title={t("run.pb.title")} data-testid="run-bests">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PB_DISTANCES_M.map((d) => {
          const best = bests[d];
          return (
            <li key={d} className="rounded-lg bg-sunken px-3 py-3" data-testid={`run-pb-${d}`} data-seconds={best?.durationSec ?? ""}>
              <span className="block text-sm text-muted">{t(PB_LABEL[d])}</span>
              {best ? (
                <>
                  <bdi dir="ltr" className="block font-display text-2xl font-bold tabular-nums">{formatClock(best.durationSec)}</bdi>
                  <span className="block text-sm text-muted">{date(dateForDisplay(best.date), { day: "numeric", month: "short", year: "numeric" })}</span>
                </>
              ) : (
                <span className="block text-muted">{t("run.pb.none")}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-muted">{t("run.pb.how")}</p>
    </Card>
  );
}

function Weeks({ data, fmt }: { data: RunData; fmt: RunFmt }) {
  const { t, date, tn } = useT();
  const weeks = useMemo(() => weeklyTotals(data.entries, data.today, 8), [data.entries, data.today]);
  const max = Math.max(...weeks.map((w) => w.distanceM));
  if (max <= 0) return null;
  return (
    <Card title={t("run.weeks.title")} data-testid="run-weeks">
      <ol className="flex flex-col gap-2">
        {[...weeks].reverse().map((w, i) => (
          <li key={w.weekStart} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-center gap-3" data-testid="run-week" data-meters={Math.round(w.distanceM)}>
            <span className="truncate text-sm text-muted">{i === 0 ? t("run.weeks.this") : date(dateForDisplay(w.weekStart), { day: "numeric", month: "short" })}</span>
            <span className="h-3 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
              <span className="block h-full rounded-full bg-accent-graphic" style={{ inlineSize: `${(w.distanceM / max) * 100}%` }} />
            </span>
            <span className="text-end font-medium">
              <bdi dir="ltr" className="tabular-nums">{fmt.distance(w.distanceM)}</bdi> {fmt.unitLabel}
              <span className="sr-only"> · {tn("run.count.sessions", w.count)}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted">{t("run.weeks.hint")}</p>
    </Card>
  );
}

function Entry({ data, fmt, entry, bestOf }: { data: RunData; fmt: RunFmt; entry: CardioEntry; bestOf: number[] }) {
  const { t, date } = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const testSeconds = runTestSeconds(entry);
  const saved = savedAsTest(data.tests, entry.sessionId);
  const pace = fmt.pace(entry.distanceM, entry.durationSec);
  const speed = fmt.speed(entry.distanceM, entry.durationSec);

  const remove = async () => {
    try {
      const { extraId } = await deleteRun(getRepo(), data.userId, entry.sessionId);
      toast.show({
        message: t("run.deleted"),
        action: { label: t("action.undo"), onClick: () => void undoDeleteRun(getRepo(), entry.sessionId, extraId).catch(() => toast.show({ tone: "danger", message: t("run.saveError") })) },
      });
    } catch {
      toast.show({ tone: "danger", message: t("run.saveError") });
    }
  };
  const asTest = async () => {
    if (testSeconds === null) return;
    setBusy(true);
    try {
      await saveRunAsTest(getRepo(), data.userId, entry, testSeconds);
      toast.show({ tone: "success", message: t("run.test.saved") });
    } catch {
      toast.show({ tone: "danger", message: t("run.saveError") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="py-3" data-testid="run-entry" data-activity={entry.activity} data-meters={Math.round(entry.distanceM)} data-seconds={entry.durationSec}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold">
            {t(ACTIVITY_LABEL[entry.activity])} · <bdi dir="ltr" className="tabular-nums">{fmt.distance(entry.distanceM)}</bdi> {fmt.unitLabel}
          </p>
          <p className="text-sm text-muted">{date(dateForDisplay(entry.date), { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <div>
              <dt className="text-sm text-muted">{t("run.duration")}</dt>
              <dd className="font-medium"><bdi dir="ltr" className="tabular-nums" data-testid="run-entry-time">{formatClock(entry.durationSec)}</bdi></dd>
            </div>
            {pace !== null && (
              <div>
                <dt className="text-sm text-muted">{t("run.pace", { unit: fmt.unitLabel })}</dt>
                <dd className="font-medium"><bdi dir="ltr" className="tabular-nums" data-testid="run-entry-pace">{pace}</bdi></dd>
              </div>
            )}
            {speed !== null && (
              <div>
                <dt className="text-sm text-muted">{t("run.speed", { unit: fmt.unitLabel })}</dt>
                <dd className="font-medium"><bdi dir="ltr" className="tabular-nums" data-testid="run-entry-speed">{speed}</bdi></dd>
              </div>
            )}
            {entry.avgHr !== null && (
              <div>
                <dt className="text-sm text-muted">{t("run.hr")}</dt>
                <dd className="font-medium"><Num value={entry.avgHr} /></dd>
              </div>
            )}
            {entry.rpe !== null && (
              <div>
                <dt className="text-sm text-muted">{t("run.rpe")}</dt>
                <dd className="font-medium"><Num value={entry.rpe} /></dd>
              </div>
            )}
          </dl>
          {(bestOf.length > 0 || entry.programDay || entry.source === "gps" || saved) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {bestOf.map((d) => (
                <Tag key={d} tone="success" icon={<Trophy />}>
                  <span data-testid="run-entry-pb">{t("run.pb.tag", { distance: t(PB_LABEL[d]) })}</span>
                </Tag>
              ))}
              {entry.programDay && <Tag>{t("run.tag.program")}</Tag>}
              {entry.source === "gps" && <Tag>{t("run.tag.gps")}</Tag>}
              {saved && <Tag tone="info"><span data-testid="run-entry-test-saved">{t("run.test.tag")}</span></Tag>}
            </div>
          )}
        </div>
        <IconButton label={t("run.delete")} icon={<Trash2 />} variant="ghost" onClick={() => void remove()} data-testid="run-entry-delete" />
      </div>
      {(testSeconds !== null && !saved) || entry.segments.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {testSeconds !== null && !saved && (
            <Button variant="secondary" size="md" loading={busy} onClick={() => void asTest()} data-testid="run-save-test">
              {t("run.test.save")}
            </Button>
          )}
          {entry.segments.length > 1 && (
            <Button variant="ghost" size="md" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="run-entry-laps-toggle">
              {t(open ? "run.laps.hide" : "run.laps.show", { n: entry.segments.length })}
            </Button>
          )}
        </div>
      ) : null}
      {saved && (
        <Link href="/progress/tests" className="mt-2 inline-flex min-h-touch items-center text-accent-ink underline underline-offset-4">
          {t("run.test.open")}
        </Link>
      )}
      {open && (
        <ol className="mt-2 flex flex-col divide-y divide-border rounded-lg bg-sunken px-3" data-testid="run-entry-laps">
          {entry.segments.map((s, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span className="text-muted">{t("run.lap", { n: i + 1 })}</span>
              <span className="flex flex-wrap items-center justify-end gap-x-3">
                <span><bdi dir="ltr" className="tabular-nums">{fmt.distance(s.distanceM)}</bdi> {fmt.unitLabel}</span>
                <bdi dir="ltr" className="font-medium tabular-nums">{formatClock(s.durationSec)}</bdi>
              </span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export function RunScreen() {
  const { t } = useT();
  const data = useRunData();
  const fmt = useRunFmt(data?.distanceUnit ?? "km");
  const [sheet, setSheet] = useState<{ live: LiveResult | null } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const bests = useMemo(() => (data ? personalBests(data.entries) : {}), [data]);

  if (!data) {
    return (
      <div className="max-w-3xl">
        <PageHeader title={t("run.title")} />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  const shown = filter === "all" ? data.entries : data.entries.filter((e) => e.activity === filter);
  const present = new Set(data.entries.map((e) => e.activity));

  return (
    <div className="flex max-w-3xl flex-col gap-4" data-testid="run-screen">
      {/* الزر في صف مستقل: بجانب العنوان يتجاوز العرض عند 320px مع خط 200%. */}
      <PageHeader title={t("run.title")} className="mb-0 lg:mb-0" />
      <div>
        <Button iconStart={<Plus />} onClick={() => setSheet({ live: null })} data-testid="run-log-open">
          {t("run.log.open")}
        </Button>
      </div>
      <ProgramCard data={data} />
      <LiveRunPanel userId={data.userId} fmt={fmt} onFinish={(live) => setSheet({ live })} />
      {data.entries.length === 0 ? (
        <Card>
          <EmptyState icon={<Footprints />} title={t("run.empty.title")} body={t("run.empty.body")} />
        </Card>
      ) : (
        <>
          <Bests data={data} />
          <Weeks data={data} fmt={fmt} />
          <Card title={t("run.list.title")} data-testid="run-list">
            {present.size > 1 && (
              <SegmentedControl<Filter>
                label={t("run.activity")}
                value={filter}
                onChange={setFilter}
                className="mb-2"
                options={[{ value: "all" as Filter, label: t("run.filter.all") }, ...(["run", "walk", "bike", "row"] as const).filter((a) => present.has(a)).map((a) => ({ value: a as Filter, label: t(ACTIVITY_LABEL[a]) }))]}
              />
            )}
            <ul className="flex flex-col divide-y divide-border">
              {shown.slice(0, 60).map((e) => (
                <Entry key={e.sessionId} data={data} fmt={fmt} entry={e} bestOf={PB_DISTANCES_M.filter((d) => bests[d]?.sessionId === e.sessionId)} />
              ))}
            </ul>
            {shown.length > 60 && (
              <Link href="/history" className={buttonClasses({ variant: "ghost", size: "md" })}>
                {t("run.list.more")}
              </Link>
            )}
          </Card>
        </>
      )}
      <p className="flex items-start gap-2 text-sm text-muted">
        <Timer className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t("run.note.storage")}
      </p>
      {sheet && <RunSaveSheet data={data} fmt={fmt} live={sheet.live} onClose={() => setSheet(null)} onSaved={() => setSheet(null)} />}
    </div>
  );
}
