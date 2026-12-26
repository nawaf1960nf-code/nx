"use client";

import { useRouter } from "next/navigation";
import { BedDouble, CalendarClock, Check, ClipboardCheck, Footprints, History, MessageSquareQuote, Play, RotateCcw, ScrollText, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { programRef, useCalendarState, useEffectiveDay } from "@/components/coach/hooks";
import { ReminderBanner } from "@/components/coach/reminder";
import { Button, ButtonLink, Sheet, Skeleton, SkeletonGroup, Surface, Tag, cn, useToast } from "@/components/ui";
import { CountUp, NAV_FORWARD, Reveal, Stagger } from "@/components/ui/motion";
import { muscleNames, restText, targetText, useText } from "@/components/workout/shared";
import { weekNudge } from "@/lib/coach/motivation";
import { planWithCalendar } from "@/lib/coach/schedule";
import { useActiveSession } from "@/lib/db/hooks";
import type { ISODate, Readiness, WorkoutSession } from "@/lib/domain/types";
import { assessReadiness } from "@/lib/engine";
import { loadExerciseLibrary } from "@/lib/exercises";
import { Num, useT } from "@/lib/i18n/react";
import { combineAdjust, displayDuration } from "@/lib/modes/apply";
import type { WeekPlan, WeekPlanDay } from "@/lib/programs";
import { useFigureSex } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { dateForDisplay, localDate } from "@/lib/workout/dates";
import { usePrecacheWorkoutRoutes } from "@/lib/workout/offline";
import { NO_ADJUST, adjustFromReadiness, buildSteps, requiredSets, summarizeSteps, type PlanSourceDay } from "@/lib/workout/plan";
import {
  changeStartDate,
  dayStatuses,
  saveReadiness,
  useActiveProgram,
  useReadinessLog,
  useSessions,
  useToday,
  type ActiveProgram,
  type DayStatus,
} from "@/lib/workout/program-state";
import { startWorkout } from "@/lib/workout/session";
import { loadReadinessChoice, saveReadinessChoice, type ReadinessChoice } from "@/lib/workout/store";
import { BodyStage } from "./body-stage";
import { CoachLinks, ModesCard, NudgeCard } from "./coach-cards";
import { FirstRun } from "./first-run";
import { CoachVerdict, ReadinessRows, ReadinessSheet } from "./readiness";
import { StartDatePicker } from "./start-date";

function TodaySkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-5 w-56" />
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="mx-auto size-11 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-[21rem] w-full rounded-2xl" />
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-[4.5rem] w-full rounded-xl" />
    </SkeletonGroup>
  );
}

/** جلسة مفتوحة ليست من بطاقة اليوم (تمرين من شاشة الجسم مثلًا): نعرض الرجوع لها أولًا. */
function ResumeBanner({ session }: { session: WorkoutSession }) {
  const { t } = useT();
  const router = useRouter();
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent-soft p-4 shadow-plate" data-testid="resume-banner">
      <div className="min-w-0">
        <p className="text-sm text-muted">{t("today.resume.label")}</p>
        <p className="font-display text-lg font-bold">{session.title}</p>
      </div>
      <Button size="lg" iconStart={<Play fill="currentColor" />} onClick={() => router.push("/workout", { transitionTypes: NAV_FORWARD })} data-testid="resume-button">
        {t("today.resume")}
      </Button>
    </div>
  );
}

const STATUS_LABEL: Record<DayStatus, "today.day.done" | "today.day.missed" | "today.day.today" | "today.day.planned" | "today.day.rest"> = {
  done: "today.day.done",
  missed: "today.day.missed",
  today: "today.day.today",
  upcoming: "today.day.planned",
  rest: "today.day.rest",
};

function WeekStrip({ plan, statuses, today, selected, onSelect }: { plan: WeekPlan; statuses: DayStatus[]; today: ISODate; selected: number; onSelect: (index: number) => void }) {
  const { t, date } = useT();
  const text = useText();
  const selectedRef = useRef<HTMLLIElement | null>(null);
  // على الشاشات الضيقة الشريط يتمرر أفقيًا داخل نفسه (كل زر 48px على الأقل): نُظهر اليوم المختار.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [selected]);
  return (
    // بار عليه أقراص: كل يوم قرص، والخط خلفها هو البار. الأقراص تنزلق عليه عند أول ظهور فقط.
    <Stagger
      as="ol"
      kind="plates"
      aria-label={t("today.weekStrip")}
      className="relative -mx-4 grid grid-cols-[repeat(7,minmax(3rem,1fr))] overflow-x-auto px-4 pt-1 pb-1 sm:mx-0 sm:px-0"
      data-testid="week-strip"
    >
      {plan.days.map((day, index) => {
        const status = statuses[index];
        const value = dateForDisplay(day.date);
        const isToday = day.date === today;
        const isSelected = index === selected;
        const name = day.day ? text(day.day.shortName ?? day.day.name) : t("today.day.rest");
        return (
          <li key={day.date} ref={isSelected ? selectedRef : undefined} aria-current={isToday ? "date" : undefined} className="flex min-w-0">
            <button
              type="button"
              aria-pressed={isSelected}
              data-testid={`week-day-${index}`}
              data-status={status}
              onClick={() => onSelect(index)}
              className="group flex min-h-touch w-full min-w-0 flex-col items-center gap-0.5 rounded-lg pb-1 press"
            >
              <span className={cn("text-xs", isSelected ? "font-bold text-fg" : "text-muted")} aria-hidden="true">
                {date(value, { weekday: "narrow", timeZone: "UTC" })}
              </span>
              <span className="sr-only">{date(value, { weekday: "long", timeZone: "UTC" })}</span>
              {/* القرص على البار: الخط يمتد خلف كل قرص بعرض الخانة فيتصل بين الأيام. */}
              <span className={cn("relative flex h-12 w-full items-center justify-center before:absolute before:inset-x-0 before:top-1/2 before:h-1 before:-translate-y-1/2 before:bg-border", index === 0 && "before:start-1/2", index === plan.days.length - 1 && "before:end-1/2")}>
                <span
                  className={cn(
                    "relative flex items-center justify-center rounded-full transition-[transform,background-color,color,box-shadow] duration-(--dur-base) ease-spring",
                    status === "rest" ? "size-8" : "size-11",
                    isSelected
                      ? "scale-110 bg-fg text-bg shadow-e2"
                      : status === "done"
                        ? "bg-success-soft text-success shadow-plate"
                        : status === "missed"
                          ? "bg-danger-soft text-danger shadow-plate"
                          : status === "rest"
                            ? "bg-sunken text-muted shadow-plate"
                            : "bg-raised text-fg shadow-plate group-hover:bg-surface",
                    isToday && !isSelected && "outline-2 outline-offset-2 outline-accent-graphic",
                    isToday && status === "today" && "pulse-now",
                  )}
                >
                  <Num value={value.getUTCDate()} className={cn("font-display font-bold leading-none", status === "rest" ? "text-sm" : "text-lg")} />
                </span>
              </span>
              <span className="flex h-4 items-center" aria-hidden="true">
                {status === "done" && <Check className="size-4 text-success" strokeWidth={3} />}
                {status === "missed" && <X className="size-4 text-danger" strokeWidth={3} />}
                {status === "today" && <span className="size-2 rounded-full bg-accent-graphic" />}
                {status === "upcoming" && <span className="size-2 rounded-full border border-border-strong" />}
                {status === "rest" && <span className="h-0.5 w-3 rounded-full bg-border-strong" />}
              </span>
              {/* الاسم القصير يلتف على سطرين بدل أن يُقص. */}
              <span className={cn("max-w-full px-0.5 text-center text-xs leading-tight [overflow-wrap:anywhere]", isSelected ? "font-bold text-fg" : "text-muted")} data-testid={`week-day-name-${index}`}>
                {name}
                <span className="sr-only">
                  {t("list.separator")}
                  {t(STATUS_LABEL[status])}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </Stagger>
  );
}

function PlanList({ day }: { day: PlanSourceDay }) {
  const { t } = useT();
  const text = useText();
  const steps = useMemo(() => buildSteps(day, { lookup: () => undefined }), [day]);
  const groups: { name: string; rows: { id: string; name: string; meta: string; rest: string | null; tag: string | null }[] }[] = [];
  for (const step of steps) {
    const name = text(step.sectionName);
    let group = groups[groups.length - 1];
    if (!group || group.name !== name) {
      group = { name, rows: [] };
      groups.push(group);
    }
    for (const item of step.items) {
      const n = requiredSets(step, item);
      group.rows.push({
        id: item.id,
        name: text(item.name),
        meta: `${n} × ${targetText(t, item.target)}`,
        rest: step.kind === "straight" && item.restSec > 0 ? restText(t, item.restSec, item.restRangeSec) : null,
        tag: step.kind === "superset" ? t("workout.kind.superset") : step.kind === "circuit" ? t("workout.kind.circuit") : step.kind === "interval" ? t("workout.kind.interval") : null,
      });
    }
  }
  return (
    <section aria-labelledby="plan-list" data-testid="plan-list">
      <h2 id="plan-list" className="text-lg font-bold">
        {t("today.plan")}
      </h2>
      <div className="mt-2 flex flex-col gap-4">
        {groups.map((group, gi) => (
          <div key={`${group.name}-${gi}`}>
            {group.name && <h3 className="font-sans text-sm font-bold text-muted">{group.name}</h3>}
            <ol className="mt-1 divide-y divide-border">
              {group.rows.map((row) => (
                <li key={row.id} className="flex items-baseline justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="font-medium">{row.name}</span>
                    {row.tag && <span className="ms-2 text-xs text-muted">{row.tag}</span>}
                  </span>
                  <span className="shrink-0 text-end">
                    <bdi className="font-display font-bold tabular-nums">{row.meta}</bdi>
                    {row.rest && <span className="block text-xs text-muted">{t("workout.restShort", { rest: row.rest })}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}

function PhaseSheet({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: WeekPlan }) {
  const { t } = useT();
  const text = useText();
  const phase = plan.phase;
  return (
    <Sheet open={open} onClose={onClose} title={phase ? t("today.phaseSheet.title", { name: text(phase.name) }) : t("today.phaseSheet")} description={phase ? text(phase.weeksText) : undefined}>
      {phase && (
        <div data-testid="phase-text">
          <p className="text-sm text-muted">{t("today.phaseSheet.verbatim")}</p>
          <ul className="mt-3 flex flex-col gap-3">
            {(phase.itemsText ?? []).map((item) => (
              <li key={item.ar} className="flex gap-3">
                <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent-graphic" aria-hidden="true" />
                <span dir="auto">{item.ar}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

function StartDateSheet({ open, onClose, active, today }: { open: boolean; onClose: () => void; active: ActiveProgram; today: ISODate }) {
  const { t } = useT();
  const [value, setValue] = useState<ISODate>(active.record.startedOn ?? today);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setValue(active.record.startedOn ?? today);
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("today.changeStart")}
      footer={
        <Button
          size="lg"
          fullWidth
          loading={busy}
          onClick={async () => {
            setBusy(true);
            await changeStartDate(active.record.id, value);
            setBusy(false);
            onClose();
          }}
        >
          {t("action.save")}
        </Button>
      }
    >
      <StartDatePicker today={today} value={value} onChange={setValue} />
    </Sheet>
  );
}

function TodayView({ active, today, userId }: { active: ActiveProgram; today: ISODate; userId: string }) {
  const { t, date, locale } = useT();
  const text = useText();
  const router = useRouter();
  const toast = useToast();
  const sex = useFigureSex();
  const sessions = useSessions(userId);
  const activeSession = useActiveSession(userId);
  const readinessLog = useReadinessLog(userId, today);
  const calendar = useCalendarState(active.record.id);
  const { now, plan } = useMemo(() => planWithCalendar(programRef(active), today, calendar ?? { recordId: active.record.id, weekOverrides: {} }), [active, today, calendar]);
  const todayIndex = now.status === "active" ? now.dayIndex : 0;
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked ?? todayIndex;
  const slot: WeekPlanDay = plan.days[selected];
  const baseDay = slot.day;
  // الأوضاع (رمضان/سفر/وقت قصير/تبديلات المدرب) تطبَّق بتاريخ اليوم المعروض.
  const effective = useEffectiveDay(baseDay, slot.date);
  const day: PlanSourceDay | null = effective?.day ?? baseDay;
  const isToday = slot.date === today && now.status === "active";
  const statuses = useMemo(() => dayStatuses(plan, today, sessions ?? []), [plan, today, sessions]);

  const [choice, setChoice] = useState<ReadinessChoice | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadReadinessChoice(userId, today).then((c) => !cancelled && setChoice(c));
    return () => {
      cancelled = true;
    };
  }, [userId, today]);
  const choose = useCallback(
    (c: ReadinessChoice) => {
      setChoice(c);
      void saveReadinessChoice(userId, today, c);
    },
    [userId, today],
  );

  const readiness = readinessLog?.readiness ?? null;
  const adjustment = useMemo(() => (readiness ? assessReadiness(readiness) : null), [readiness]);
  const adjusts = adjustment !== null && (adjustment.setsDelta !== 0 || adjustment.rirDelta !== 0 || adjustment.loadFactor !== 1);
  const readinessAdjust = adjusts && choice === "accept" && adjustment ? adjustFromReadiness(adjustment) : NO_ADJUST;
  const modesAdjust = effective?.adjust ?? NO_ADJUST;
  const applied = useMemo(() => combineAdjust(readinessAdjust, modesAdjust), [readinessAdjust, modesAdjust]);

  const steps = useMemo(() => (day ? buildSteps(day, { adjust: applied, lookup: () => undefined }) : []), [day, applied]);
  const summary = useMemo(() => summarizeSteps(steps), [steps]);

  const [sheet, setSheet] = useState<"readiness" | "phase" | "startDate" | null>(null);
  const [busy, setBusy] = useState(false);

  const onSaveReadiness = useCallback(
    (r: Readiness) => {
      void saveReadiness(userId, today, r, readinessLog?.id).catch(() => toast.show({ tone: "danger", message: t("today.saveError") }));
    },
    [userId, today, readinessLog?.id, toast, t],
  );

  const begin = async (result: { readiness: Readiness; choice: ReadinessChoice } | null) => {
    // الأوضاع تحتاج مكتبة التمارين؛ قبل اكتمالها لا نبدأ بتمرين غير معدَّل.
    if (!day || busy || (baseDay && !effective)) return;
    setBusy(true);
    try {
      const r = result?.readiness ?? readiness;
      const useChoice = result?.choice ?? choice;
      const adj = r ? assessReadiness(r) : null;
      if (result) choose(result.choice);
      const library = await loadExerciseLibrary();
      await startWorkout({
        userId,
        title: text(day.name),
        day,
        source: "program",
        programId: active.program.id,
        week: plan.week,
        readiness: r,
        adjust: combineAdjust(adj && useChoice === "accept" ? adjustFromReadiness(adj) : NO_ADJUST, modesAdjust),
        library,
      });
      // الورقة تُغلق قبل الانتقال: شاشة اليوم تبقى محفوظة في الخلفية.
      setSheet(null);
      setBusy(false);
      router.push("/workout", { transitionTypes: NAV_FORWARD });
    } catch {
      toast.show({ tone: "danger", message: t("today.startError") });
      setBusy(false);
    }
  };

  const onStart = () => {
    if (activeSession) {
      router.push("/workout", { transitionTypes: NAV_FORWARD });
      return;
    }
    if (!readiness || (adjusts && choice === null)) setSheet("readiness");
    else void begin(null);
  };

  const sessionIsThisDay = activeSession && activeSession.dayId === slot.dayId && activeSession.weekIndex === plan.week;
  const doneToday = statuses[selected] === "done";
  const phaseName = plan.phase ? text(plan.phase.name) : "";
  const muscles = [...summary.primary, ...summary.secondary];
  // المدة تعكس ما سيُنفَّذ فعلًا: أسبوع التخفيف (نصف المجموعات) والتقصير.
  const duration = baseDay ? displayDuration(baseDay, day ?? baseDay, effective?.notes) : null;
  const plannedPerWeek = plan.days.filter((d) => d.day !== null).length;
  const nudge = useMemo(
    () =>
      sessions && active.record.startedOn
        ? weekNudge({ sessions, startedOn: active.record.startedOn, plannedPerWeek, today, toLocalDate: (at) => localDate(new Date(at)), trainingToday: plan.days[todayIndex]?.day !== null && now.status === "active", doneToday: statuses[todayIndex] === "done" })
        : null,
    [sessions, active.record.startedOn, plannedPerWeek, today, plan.days, todayIndex, now.status, statuses],
  );
  const todaySlot = plan.days[todayIndex];

  return (
    <div data-testid="today" data-day={slot.dayId ?? "rest"} data-week={plan.week}>
      {activeSession && !sessionIsThisDay && <ResumeBanner session={activeSession} />}
      {now.status === "active" && (
        <ReminderBanner userId={userId} today={today} plannedToday={todaySlot?.day !== null} trainedToday={statuses[todayIndex] === "done" || Boolean(activeSession)} dayName={todaySlot?.day ? text(todaySlot.day.shortName ?? todaySlot.day.name) : null} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted">
        <time dateTime={today}>{date(dateForDisplay(today), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</time>
        <button type="button" onClick={() => setSheet("phase")} className="-my-2 flex min-h-touch items-center gap-2 rounded-md text-fg underline decoration-border-strong underline-offset-4 hover:decoration-fg" data-testid="phase-button">
          <span data-testid="week-line">
            {t("today.week", { week: plan.week, total: active.program.weeks })}
            {phaseName && (
              <>
                <span className="mx-2 inline-block h-3 w-px bg-border-strong align-middle" aria-hidden="true" />
                {phaseName}
              </>
            )}
          </span>
        </button>
      </div>

      {now.status === "not_started" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-info-soft p-4" data-testid="not-started">
          <p className="flex items-center gap-2 font-medium">
            <CalendarClock className="size-5 shrink-0 text-info" aria-hidden="true" />
            {t("today.notStarted", { date: date(dateForDisplay(active.record.startedOn ?? today), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) })}
          </p>
          <Button variant="secondary" size="md" onClick={() => setSheet("startDate")}>
            {t("today.changeStart")}
          </Button>
        </div>
      )}
      {now.status === "finished" && (
        <p className="mt-3 rounded-xl bg-success-soft p-4 font-medium" data-testid="program-finished">
          {t("today.finished", { weeks: active.program.weeks })}
        </p>
      )}

      <div className="mt-2">
        <WeekStrip plan={plan} statuses={statuses} today={today} selected={selected} onSelect={setPicked} />
      </div>

      <div className="mt-2 lg:mt-6 lg:grid lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start lg:gap-10">
        {/* المسرح: الجسم في طرف، رقم الأسبوع مخطط خلفه، واسم التمرين فوق أسفله. عنصر واحد بدل بطاقات متراصة. */}
        <Reveal as="section" kind="scale" aria-labelledby="day-heading" className="knurl relative isolate overflow-hidden rounded-2xl bg-sunken shadow-plate lg:sticky lg:top-8" data-testid="stage">
          <span aria-hidden="true" className="num-outline pointer-events-none absolute -top-5 start-3 -z-10 select-none font-display text-stamp font-black lg:text-stamp-lg">
            <bdi data-num="" dir="ltr">
              {plan.week}
            </bdi>
          </span>
          <BodyStage
            sex={sex}
            primary={summary.primary}
            secondary={summary.secondary}
            label={day ? t("today.body.alt", { muscles: muscleNames(muscles, locale) }) : t("today.body.rest")}
            className="ms-auto h-60 w-[66%] pt-3 pe-2 lg:h-[26rem] lg:w-[70%] lg:pt-6"
          />
          <div className="relative -mt-24 bg-linear-to-t from-sunken from-55% to-transparent px-4 pt-12 pb-4 lg:-mt-20 lg:px-6 lg:pb-6">
            {day ? (
              <>
                <p className="text-sm font-medium text-muted">{isToday ? t("today.workout") : date(dateForDisplay(slot.date), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
                <h1 id="day-heading" className="pb-[0.12em] text-4xl font-black lg:text-5xl" data-testid="day-name">
                  {text(day.shortName ?? day.name)}
                </h1>
                <p className="font-medium text-muted lg:text-lg">{text(day.name)}</p>
                <ul className="mt-2 hidden flex-wrap gap-1.5 lg:flex" aria-label={t("today.muscles")}>
                  {summary.primary.slice(0, 6).map((id) => (
                    <li key={id}>
                      <Tag tone="accent">{MUSCLE_NAMES[id][locale]}</Tag>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div data-testid="rest-day">
                <p className="text-sm font-medium text-muted">{isToday ? t("today.title") : date(dateForDisplay(slot.date), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
                <h1 id="day-heading" className="flex items-center gap-3 pb-[0.12em] text-4xl font-black lg:text-5xl">
                  <BedDouble className="size-9 shrink-0 text-muted" aria-hidden="true" />
                  {t("today.rest.title")}
                </h1>
                <p className="mt-1 text-muted lg:text-lg">{t("today.rest.body")}</p>
              </div>
            )}
          </div>
        </Reveal>

        <div className="mt-4 flex flex-col gap-4 lg:mt-0 lg:gap-6">
          {day && (
            <>
              <Reveal as="dl" delay={120} className="flex px-1 lg:border-y lg:border-border lg:px-0 lg:py-4">
                {[
                  { label: t("today.duration"), value: duration && duration.min !== duration.max ? `${duration.min}–${duration.max}` : String(duration?.min ?? day.estMinutes), unit: t("unit.min.short"), id: "duration", count: null },
                  { label: t("today.exercises"), value: String(summary.exercises), id: "exercises", count: summary.exercises },
                  { label: t("today.sets"), value: String(summary.sets), id: "sets", count: summary.sets },
                ].map((stat) => (
                  <div key={stat.id} className="min-w-0 flex-auto border-s border-border ps-3 first:border-s-0 first:ps-0">
                    <dt className="text-sm text-muted">{stat.label}</dt>
                    <dd className="whitespace-nowrap font-display text-2xl font-black leading-tight sm:text-3xl" data-testid={`stat-${stat.id}`}>
                      {stat.count !== null ? (
                        <CountUp value={stat.count} />
                      ) : (
                        <bdi data-num="" dir="ltr">
                          {stat.value}
                        </bdi>
                      )}
                      {stat.unit && <span className="ms-1 font-sans text-sm font-medium text-muted">{stat.unit}</span>}
                    </dd>
                  </div>
                ))}
              </Reveal>

              {doneToday && !activeSession && (
                <p className="flex items-center gap-2 rounded-xl bg-success-soft p-3 font-medium text-success" data-testid="day-done">
                  <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                  {t("today.doneNote")}
                </p>
              )}

              <Reveal delay={180} className="lg:max-w-md">
                <Button
                  size="xl"
                  fullWidth
                  loading={busy}
                  variant={doneToday && !activeSession ? "secondary" : "primary"}
                  iconStart={doneToday && !activeSession ? <RotateCcw /> : <Play fill="currentColor" />}
                  onClick={onStart}
                  data-testid="start-workout"
                >
                  {busy ? t("today.starting") : activeSession ? t("today.resume") : doneToday ? t("today.again") : t("today.start")}
                </Button>
              </Reveal>

              {adjustment && !activeSession && <CoachVerdict adjustment={adjustment} choice={choice} onChoose={choose} />}

              {effective && <ModesCard notes={effective.notes} />}

              {(day.intro || day.coachNote) && (
                <Surface tone="flat" padding="md" className="flex flex-col gap-2" data-testid="coach-note">
                  {day.intro && <p dir="auto">{text(day.intro)}</p>}
                  {day.coachNote && (
                    <p className="flex gap-2 text-muted" dir="auto">
                      <MessageSquareQuote className="mt-1 size-5 shrink-0 text-accent-graphic" aria-hidden="true" />
                      <span>{text(day.coachNote)}</span>
                    </p>
                  )}
                </Surface>
              )}
            </>
          )}

          {plan.stepsPerDay && (
            <p className="flex items-center gap-2 text-muted" data-testid="steps-goal">
              <Footprints className="size-5 shrink-0" aria-hidden="true" />
              {plan.stepsPerDay.min === plan.stepsPerDay.max
                ? t("today.steps", { n: plan.stepsPerDay.min })
                : t("today.stepsRange", { min: plan.stepsPerDay.min, max: plan.stepsPerDay.max })}
            </p>
          )}

          {plan.tests.length > 0 && (
            <div className="flex gap-3 rounded-xl bg-info-soft p-4" data-testid="tests-reminder" role="note">
              <ClipboardCheck className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
              <div>
                <p className="font-bold">{t("today.tests.title")}</p>
                <ul className="mt-1 text-sm">
                  {plan.tests.map((test) => (
                    <li key={`${test.test}-${test.when}`}>
                      {t(test.test === "fitness" ? "today.tests.fitness" : "today.tests.run3k")} {test.when === "end_of_week" ? t("today.tests.endOfWeek") : t("today.tests.anyDay")}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {isToday && <NudgeCard nudge={nudge} userId={userId} sessions={sessions ?? []} />}

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="md" iconStart={<ScrollText />} onClick={() => setSheet("phase")} data-testid="phase-open">
              {t("today.phaseSheet")}
            </Button>
            <ButtonLink href="/history" variant="secondary" size="md" iconStart={<History />} data-testid="history-link">
              {t("today.history")}
            </ButtonLink>
            <CoachLinks />
          </div>

          {day && !activeSession && <ReadinessRows value={readiness} onSave={onSaveReadiness} />}
          {day && <PlanList day={day} />}
        </div>
      </div>

      <ReadinessSheet open={sheet === "readiness"} onClose={() => setSheet(null)} initial={readiness} onAnswered={onSaveReadiness} onStart={(result) => void begin(result)} busy={busy} />
      <PhaseSheet open={sheet === "phase"} onClose={() => setSheet(null)} plan={plan} />
      <StartDateSheet open={sheet === "startDate"} onClose={() => setSheet(null)} active={active} today={today} />
    </div>
  );
}

/** شاشة اليوم: تمرين اليوم من البرنامج النشط، أو حالة أول تشغيل. */
export function TodayScreen() {
  usePrecacheWorkoutRoutes();
  const userId = useUserId();
  const today = useToday();
  const active = useActiveProgram(userId);
  const activeSession = useActiveSession(userId);
  if (active === undefined || today === null) return <TodaySkeleton />;
  if (active === null) {
    return (
      <>
        {activeSession && <ResumeBanner session={activeSession} />}
        <FirstRun userId={userId} today={today} />
      </>
    );
  }
  return <TodayView active={active} today={today} userId={userId} />;
}
