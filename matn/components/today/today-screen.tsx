"use client";

import { useRouter } from "next/navigation";
import { BedDouble, CalendarClock, Check, ClipboardCheck, Footprints, History, MessageSquareQuote, Play, RotateCcw, ScrollText, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { programRef, useCalendarState, useEffectiveDay } from "@/components/coach/hooks";
import { ReminderBanner } from "@/components/coach/reminder";
import { Button, ButtonLink, Sheet, Skeleton, SkeletonGroup, Surface, Tag, cn, useToast } from "@/components/ui";
import { MusclePair, muscleNames, restText, targetText, useText } from "@/components/workout/shared";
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
import { CoachLinks, ModesCard, NudgeCard } from "./coach-cards";
import { FirstRun } from "./first-run";
import { CoachVerdict, ReadinessRows, ReadinessSheet } from "./readiness";
import { StartDatePicker } from "./start-date";

function TodaySkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-5 w-56" />
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-60 w-full rounded-2xl" />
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
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent-soft p-4" data-testid="resume-banner">
      <div className="min-w-0">
        <p className="text-sm text-muted">{t("today.resume.label")}</p>
        <p className="font-display text-lg font-bold">{session.title}</p>
      </div>
      <Button size="lg" iconStart={<Play fill="currentColor" />} onClick={() => router.push("/workout")} data-testid="resume-button">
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
    <ol aria-label={t("today.weekStrip")} className="relative -mx-4 grid grid-cols-[repeat(7,minmax(3rem,1fr))] gap-0.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:gap-1.5 sm:px-0" data-testid="week-strip">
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
              className={cn(
                "flex min-h-touch w-full min-w-0 flex-col items-center gap-0.5 rounded-lg border py-2 transition-ui active:scale-[0.97]",
                isSelected ? "border-fg bg-fg text-bg" : isToday ? "border-border-strong bg-sunken text-muted" : "border-transparent bg-sunken text-muted hover:border-border-strong",
              )}
            >
              <span className="text-xs" aria-hidden="true">
                {date(value, { weekday: "narrow", timeZone: "UTC" })}
              </span>
              <span className="sr-only">{date(value, { weekday: "long", timeZone: "UTC" })}</span>
              <Num value={value.getUTCDate()} className={cn("font-display text-lg font-bold leading-none", !isSelected && "text-fg")} />
              <span className="mt-1 flex h-4 items-center" aria-hidden="true">
                {status === "done" && <Check className={cn("size-4", isSelected ? "text-bg" : "text-success")} strokeWidth={3} />}
                {status === "missed" && <X className={cn("size-4", isSelected ? "text-bg" : "text-danger")} strokeWidth={3} />}
                {status === "today" && <span className="size-2 rounded-full bg-accent" />}
                {status === "upcoming" && <span className="size-2 rounded-full border border-border-strong" />}
                {status === "rest" && <span className="h-0.5 w-3 rounded-full bg-border-strong" />}
              </span>
              {/* الاسم القصير يلتف على سطرين بدل أن يُقص. */}
              <span className="max-w-full px-0.5 text-center text-xs leading-tight [overflow-wrap:anywhere]" data-testid={`week-day-name-${index}`}>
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
    </ol>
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
      router.push("/workout");
    } catch {
      toast.show({ tone: "danger", message: t("today.startError") });
      setBusy(false);
    }
  };

  const onStart = () => {
    if (activeSession) {
      router.push("/workout");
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

      <div className="mt-3">
        <WeekStrip plan={plan} statuses={statuses} today={today} selected={selected} onSelect={setPicked} />
      </div>

      <div className="mt-3 lg:mt-6 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-10">
        <div className="relative overflow-hidden rounded-2xl bg-sunken">
          <MusclePair
            sex={sex}
            primary={summary.primary}
            secondary={summary.secondary}
            label={day ? t("today.body.alt", { muscles: muscleNames(muscles, locale) }) : t("today.body.rest")}
            className="h-48 px-6 pt-3 pb-2 lg:h-[30rem] lg:pt-8 lg:pb-5"
          />
        </div>

        <div className="mt-4 flex flex-col gap-4 lg:mt-0 lg:gap-6">
          {day ? (
            <>
              <div>
                <p className="text-sm font-medium text-muted">{isToday ? t("today.workout") : date(dateForDisplay(slot.date), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
                <h1 className="pb-[0.12em] text-3xl font-black lg:text-5xl" data-testid="day-name">
                  {text(day.shortName ?? day.name)}
                </h1>
                <p className="text-lg font-medium text-muted">{text(day.name)}</p>
                <ul className="mt-2 hidden flex-wrap gap-1.5 lg:flex" aria-label={t("today.muscles")}>
                  {summary.primary.slice(0, 6).map((id) => (
                    <li key={id}>
                      <Tag tone="accent">{MUSCLE_NAMES[id][locale]}</Tag>
                    </li>
                  ))}
                </ul>
              </div>

              <dl className="flex lg:border-y lg:border-border lg:py-4">
                {[
                  { label: t("today.duration"), value: duration && duration.min !== duration.max ? `${duration.min}–${duration.max}` : String(duration?.min ?? day.estMinutes), unit: t("unit.min.short"), id: "duration" },
                  { label: t("today.exercises"), value: String(summary.exercises), id: "exercises" },
                  { label: t("today.sets"), value: String(summary.sets), id: "sets" },
                ].map((stat) => (
                  <div key={stat.id} className="flex-1 border-s border-border ps-4 first:border-s-0 first:ps-0">
                    <dt className="text-sm text-muted">{stat.label}</dt>
                    <dd className="font-display text-2xl font-extrabold leading-tight" data-testid={`stat-${stat.id}`}>
                      <bdi data-num="" dir="ltr">
                        {stat.value}
                      </bdi>
                      {stat.unit && <span className="ms-1 font-sans text-sm font-medium text-muted">{stat.unit}</span>}
                    </dd>
                  </div>
                ))}
              </dl>

              {doneToday && !activeSession && (
                <p className="flex items-center gap-2 rounded-xl bg-success-soft p-3 font-medium text-success" data-testid="day-done">
                  <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden="true" />
                  {t("today.doneNote")}
                </p>
              )}

              <Button
                size="xl"
                fullWidth
                loading={busy}
                variant={doneToday && !activeSession ? "secondary" : "primary"}
                iconStart={doneToday && !activeSession ? <RotateCcw /> : <Play fill="currentColor" />}
                className="lg:max-w-md"
                onClick={onStart}
                data-testid="start-workout"
              >
                {busy ? t("today.starting") : activeSession ? t("today.resume") : doneToday ? t("today.again") : t("today.start")}
              </Button>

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
          ) : (
            <div data-testid="rest-day">
              <p className="text-sm font-medium text-muted">{isToday ? t("today.title") : date(dateForDisplay(slot.date), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</p>
              <h1 className="flex items-center gap-3 pb-[0.12em] text-3xl font-black lg:text-5xl">
                <BedDouble className="size-9 shrink-0 text-muted" aria-hidden="true" />
                {t("today.rest.title")}
              </h1>
              <p className="mt-2 text-lg text-muted">{t("today.rest.body")}</p>
            </div>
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
