"use client";

import { ArrowDown, ArrowUp, CalendarRange, Check, ChevronLeft, ChevronRight, Circle, Moon, Plus, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { programRef, saveCalendar, useCalendarState } from "@/components/coach/hooks";
import { ReasonLine } from "@/components/coach/reason";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink, EmptyState, IconButton, SegmentedControl, Sheet, Skeleton, SkeletonGroup, Tag, cn, useToast } from "@/components/ui";
import { useText } from "@/components/workout/shared";
import {
  addMonths,
  calendarDay,
  doneDateSet,
  markRest,
  missedWeeksBefore,
  missingDays,
  monthGrid,
  monthOf,
  monthSummary,
  moveDay,
  orderForWeek,
  placeDay,
  planForWeek,
  shiftedStart,
  suggestReschedule,
  swapSlots,
  warningsFor,
  type CalendarDayState,
  type MonthRef,
  type WeekSlots,
} from "@/lib/coach/schedule";
import { getRepo } from "@/lib/db";
import type { ISODate, Localized } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { currentWeek } from "@/lib/programs";
import { useUserId } from "@/lib/session/user";
import { dateForDisplay, localDate } from "@/lib/workout/dates";
import { changeStartDate, dayStatuses, useActiveProgram, useSessions, useToday, type ActiveProgram, type DayStatus } from "@/lib/workout/program-state";

const toLocalDate = (at: string) => localDate(new Date(at));

const STATE_LABEL: Record<CalendarDayState, MessageKey> = {
  done: "calendar.state.done",
  missed: "calendar.state.missed",
  today: "calendar.state.today",
  upcoming: "calendar.state.upcoming",
  rest: "calendar.state.rest",
  outside: "calendar.state.outside",
};

/** علامة الحالة: شكل + لون (لا نعتمد على اللون وحده). */
function StateMark({ state, className }: { state: CalendarDayState; className?: string }) {
  const base = cn("flex size-6 shrink-0 items-center justify-center rounded-full", className);
  if (state === "done") return <span className={cn(base, "bg-success text-bg")} aria-hidden="true"><Check className="size-4" strokeWidth={3} /></span>;
  if (state === "missed") return <span className={cn(base, "border-2 border-danger text-danger")} aria-hidden="true"><X className="size-3.5" strokeWidth={3} /></span>;
  if (state === "today") return <span className={cn(base, "bg-accent text-on-accent")} aria-hidden="true"><Circle className="size-2.5 fill-current" /></span>;
  if (state === "upcoming") return <span className={cn(base, "border-2 border-border-strong")} aria-hidden="true" />;
  if (state === "rest") return <span className={cn(base, "text-subtle")} aria-hidden="true"><Moon className="size-4" /></span>;
  return <span className={base} aria-hidden="true" />;
}

type Scope = "week" | "all";

function useFinePointer(): boolean {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(hover: hover) and (pointer: fine)");
    if (!mq) return;
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return fine;
}

function Body({ active, today, userId }: { active: ActiveProgram; today: ISODate; userId: string }) {
  const { t, tn, date } = useT();
  const text = useText();
  const toast = useToast();
  const sessions = useSessions(userId);
  const calendar = useCalendarState(active.record.id);
  const ref = useMemo(() => programRef(active), [active]);
  const now = useMemo(() => currentWeek(ref.startedOn, today, active.program.weeks), [ref.startedOn, today, active.program.weeks]);
  const [view, setView] = useState<"week" | "month">("week");
  const [week, setWeek] = useState(now.week);
  const [month, setMonth] = useState<MonthRef>(() => monthOf(today));
  const [scope, setScope] = useState<Scope>("week");
  const [placeAt, setPlaceAt] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const finePointer = useFinePointer();

  const dayName = useCallback(
    (dayId: string | null): string => {
      const d = dayId ? active.program.days.find((x) => x.id === dayId) : undefined;
      return d ? text(d.shortName ?? d.name) : t("calendar.rest");
    },
    [active.program.days, text, t],
  );
  const dayNames = useMemo(() => {
    const out: Record<string, Localized> = {};
    for (const d of active.program.days) out[d.id] = d.shortName ?? d.name;
    return out;
  }, [active.program.days]);

  if (!calendar || !sessions) {
    return (
      <SkeletonGroup>
        <Skeleton className="h-64 w-full rounded-xl" />
      </SkeletonGroup>
    );
  }

  const cal = calendar;
  const plan = planForWeek(ref, week, cal);
  const order = orderForWeek(ref, week, cal);
  const statuses: DayStatus[] = now.status === "not_started" ? plan.days.map((d) => (d.day ? "upcoming" : "rest")) : dayStatuses(plan, today, sessions);
  const isCurrent = now.status === "active" && week === now.week;
  const pastWeek = now.status === "finished" || (now.status === "active" && week < now.week);
  const editable = (i: number) => !pastWeek && plan.days[i].date >= today && statuses[i] !== "done";
  const hasOverride = cal.weekOverrides[String(week)] !== undefined;
  const hasCustomAll = active.record.weekOrder !== null;
  const warnings = warningsFor(active.program, order);
  const missing = missingDays(active.program, order);
  const slotDates: Record<string, ISODate> = {};
  plan.days.forEach((d, i) => (slotDates[String(i)] = d.date));
  const longDate = (d: ISODate) => date(dateForDisplay(d), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const reschedule = isCurrent ? suggestReschedule(active.program, order, statuses, now.dayIndex) : null;
  const missedWeeks = missedWeeksBefore({ startedOn: ref.startedOn, today, totalWeeks: active.program.weeks, sessions, toLocalDate });

  const persist = async (next: WeekSlots, forceWeek = false) => {
    if (busy) return;
    setBusy(true);
    try {
      if (scope === "all" && !forceWeek) {
        // الترتيب الدائم في سجل البرنامج نفسه؛ تعديل هذا الأسبوع الخاص يُلغى حتى لا يحجب الترتيب الجديد.
        await getRepo().updateRecord("userPrograms", active.record.id, { weekOrder: next });
        if (hasOverride) {
          const rest = { ...cal.weekOverrides };
          delete rest[String(week)];
          await saveCalendar(userId, { recordId: active.record.id, weekOverrides: rest });
        }
      } else {
        await saveCalendar(userId, { recordId: active.record.id, weekOverrides: { ...cal.weekOverrides, [String(week)]: next } });
      }
      toast.show({ message: t("calendar.saved"), tone: "success" });
    } catch {
      toast.show({ message: t("calendar.saveError"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (hasOverride) {
        const rest = { ...cal.weekOverrides };
        delete rest[String(week)];
        await saveCalendar(userId, { recordId: active.record.id, weekOverrides: rest });
      } else if (hasCustomAll) {
        await getRepo().updateRecord("userPrograms", active.record.id, { weekOrder: null });
      }
      toast.show({ message: t("calendar.reset.done") });
    } catch {
      toast.show({ message: t("calendar.saveError"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const shift = async () => {
    if (busy || missedWeeks <= 0) return;
    setBusy(true);
    try {
      await changeStartDate(active.record.id, shiftedStart(ref.startedOn, missedWeeks));
      await saveCalendar(userId, { recordId: active.record.id, weekOverrides: {} });
      setWeek(Math.max(1, now.week - missedWeeks));
      toast.show({ message: t("calendar.shift.done"), tone: "success" });
    } catch {
      toast.show({ message: t("calendar.saveError"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (to: number) => (event: DragEvent) => {
    event.preventDefault();
    const from = dragFrom;
    setDragFrom(null);
    if (from === null || from === to || !editable(from) || !editable(to)) return;
    void persist(swapSlots(order, from, to));
  };

  const done = doneDateSet(sessions, toLocalDate);
  const grid = monthGrid(month);
  const monthDays = grid.flat().map((d) => calendarDay({ date: d, ref, cal, today, done }));
  const inMonth = (d: ISODate) => Number(d.slice(5, 7)) === month.month;
  const summary = monthSummary(monthDays.filter((d) => inMonth(d.date)));
  const monthTitle = date(new Date(Date.UTC(month.year, month.month - 1, 1)), { month: "long", year: "numeric", timeZone: "UTC" });
  const weekdayShort = (d: ISODate) => date(dateForDisplay(d), { weekday: "short", timeZone: "UTC" });

  return (
    <div data-testid="calendar-body" data-week={week} data-view={view}>
      {missedWeeks > 0 && now.status === "active" && (
        <section className="mb-4 rounded-xl border border-border-strong bg-surface p-4" data-testid="calendar-shift" data-weeks={missedWeeks}>
          <h2 className="font-display text-lg font-bold">{tn("calendar.shift.title", missedWeeks)}</h2>
          <p className="mt-1">{t("calendar.shift.body", { week: now.week, resume: Math.max(1, now.week - missedWeeks) })}</p>
          <p className="mt-1 text-sm text-muted">
            <span className="font-bold text-fg">{t("coach.why")}</span> {t("calendar.shift.why")}
          </p>
          <Button className="mt-3" onClick={() => void shift()} disabled={busy} data-testid="calendar-shift-apply">
            {t("calendar.shift.apply")}
          </Button>
        </section>
      )}

      {reschedule && view === "week" && (
        <section className="mb-4 rounded-xl border border-border-strong bg-surface p-4" data-testid="calendar-missed">
          <h2 className="font-display text-lg font-bold">{t("calendar.missed.title")}</h2>
          <ReasonLine reason={reschedule.reason} resolve={{ names: dayNames, dates: slotDates }} className="mt-1 text-sm text-muted" />
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {reschedule.moved.map((m) => (
              <li key={m.dayId}>{t("calendar.missed.moved", { day: dayName(m.dayId), date: longDate(plan.days[m.to].date) })}</li>
            ))}
            {reschedule.dropped.map((id) => (
              <li key={id}>{t("calendar.missed.dropped", { day: dayName(id) })}</li>
            ))}
          </ul>
          {reschedule.warnings.map((w, i) => (
            <ReasonLine key={i} reason={w.reason} resolve={{ names: dayNames }} className="mt-1 text-sm text-muted" />
          ))}
          <Button className="mt-3" onClick={() => void persist(reschedule.week, true)} disabled={busy} data-testid="calendar-missed-apply">
            {t("calendar.missed.apply")}
          </Button>
        </section>
      )}

      <SegmentedControl
        label={t("calendar.view")}
        options={[
          { value: "week", label: t("calendar.view.week") },
          { value: "month", label: t("calendar.view.month") },
        ]}
        value={view}
        onChange={setView}
        className="mb-4"
      />

      {view === "week" ? (
        <section aria-labelledby="week-title">
          <div className="flex items-center justify-between gap-2">
            <IconButton label={t("calendar.week.prev")} icon={<ChevronRight className="ltr:-scale-x-100" />} onClick={() => setWeek((w) => Math.max(1, w - 1))} disabled={week <= 1} data-testid="week-prev" />
            <div className="min-w-0 text-center">
              <h2 id="week-title" className="font-display text-lg font-bold" data-testid="week-title">
                {t("calendar.week.label", { week, total: active.program.weeks })}
              </h2>
              <p className="text-sm text-muted">
                {date(dateForDisplay(plan.startDate), { day: "numeric", month: "short", timeZone: "UTC" })} – {date(dateForDisplay(plan.endDate), { day: "numeric", month: "short", timeZone: "UTC" })}
              </p>
            </div>
            <IconButton label={t("calendar.week.next")} icon={<ChevronLeft className="ltr:-scale-x-100" />} onClick={() => setWeek((w) => Math.min(active.program.weeks, w + 1))} disabled={week >= active.program.weeks} data-testid="week-next" />
          </div>
          {!isCurrent && now.status === "active" && (
            <div className="mt-1 flex justify-center">
              <Button variant="ghost" size="md" onClick={() => setWeek(now.week)}>
                {t("calendar.week.current")}
              </Button>
            </div>
          )}

          {now.status === "not_started" && <p className="mt-2 text-sm text-muted">{t("calendar.notStarted", { date: longDate(ref.startedOn) })}</p>}
          {now.status === "finished" && <p className="mt-2 text-sm text-muted">{t("calendar.finished")}</p>}
          {pastWeek && now.status !== "finished" && <p className="mt-2 text-sm text-muted">{t("calendar.past")}</p>}

          {!pastWeek && (
            <div className="mt-3">
              <SegmentedControl
                label={t("calendar.scope")}
                options={[
                  { value: "week", label: t("calendar.scope.week") },
                  { value: "all", label: t("calendar.scope.all") },
                ]}
                value={scope}
                onChange={setScope}
              />
              <p className="mt-1 text-sm text-muted">{t(scope === "week" ? "calendar.scope.week.hint" : "calendar.scope.all.hint")}</p>
              {finePointer && <p className="mt-1 text-sm text-subtle">{t("calendar.drag.hint")}</p>}
            </div>
          )}

          <ol className="mt-3 flex flex-col gap-2" data-testid="week-list">
            {plan.days.map((slot, i) => {
              const status = statuses[i];
              const state: CalendarDayState = status;
              const can = editable(i);
              const canEarlier = can && i > 0 && editable(i - 1) && (order[i] !== null || order[i - 1] !== null);
              const canLater = can && i < 6 && editable(i + 1) && (order[i] !== null || order[i + 1] !== null);
              const name = dayName(slot.dayId);
              const training = slot.day !== null;
              return (
                <li
                  key={slot.date}
                  data-testid={`cal-day-${i}`}
                  data-day-id={slot.dayId ?? "rest"}
                  data-status={status}
                  draggable={finePointer && can && training}
                  onDragStart={finePointer && can && training ? () => setDragFrom(i) : undefined}
                  onDragEnd={() => setDragFrom(null)}
                  onDragOver={dragFrom !== null && can && dragFrom !== i ? (e) => e.preventDefault() : undefined}
                  onDrop={dragFrom !== null && can ? onDrop(i) : undefined}
                  className={cn(
                    "rounded-xl border bg-surface p-3",
                    slot.date === today ? "border-fg" : "border-border",
                    dragFrom === i && "opacity-60",
                    dragFrom !== null && dragFrom !== i && can && "border-dashed border-border-strong",
                    finePointer && can && training && "cursor-grab",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex w-12 shrink-0 flex-col items-center text-center">
                      <span className="text-xs text-muted">{weekdayShort(slot.date)}</span>
                      <span className="font-display text-xl font-bold">
                        <Num value={Number(slot.date.slice(8))} />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-bold [overflow-wrap:anywhere]", !training && "font-medium text-muted")}>{name}</p>
                      <p className="flex items-center gap-1.5 text-sm text-muted">
                        <StateMark state={state} className="size-5" />
                        {t(STATE_LABEL[state])}
                      </p>
                    </div>
                  </div>
                  {can && (training || missing.length > 0) && (
                    <div className={cn("mt-2 grid gap-2 sm:flex sm:flex-wrap", training ? "grid-cols-3" : "grid-cols-1")}>
                      {training && (
                        <>
                          <Button variant="secondary" size="md" className="px-2" iconStart={<ArrowUp />} disabled={!canEarlier || busy} aria-label={t("calendar.move.earlier.label", { name })} onClick={() => { const next = moveDay(order, i, -1); if (next) void persist(next); }} data-testid={`cal-earlier-${i}`}>
                            {t("calendar.move.earlier")}
                          </Button>
                          <Button variant="secondary" size="md" className="px-2" iconStart={<ArrowDown />} disabled={!canLater || busy} aria-label={t("calendar.move.later.label", { name })} onClick={() => { const next = moveDay(order, i, 1); if (next) void persist(next); }} data-testid={`cal-later-${i}`}>
                            {t("calendar.move.later")}
                          </Button>
                          <Button variant="ghost" size="md" iconStart={<Moon />} disabled={busy} aria-label={t("calendar.rest.make.label", { date: longDate(slot.date) })} onClick={() => void persist(markRest(order, i))} data-testid={`cal-rest-${i}`} className="px-2">
                            {t("calendar.rest.short")}
                          </Button>
                        </>
                      )}
                      {!training && missing.length > 0 && (
                        <Button variant="ghost" size="md" iconStart={<Plus />} disabled={busy} onClick={() => setPlaceAt(i)} data-testid={`cal-place-${i}`}>
                          {t("calendar.place")}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {missing.length > 0 && (
            <p className="mt-3 text-sm text-muted" data-testid="cal-dropped">
              {t("calendar.dropped", { days: missing.map((id) => dayName(id)).join(t("list.separator")) })}
            </p>
          )}

          <section className="mt-4 rounded-xl bg-sunken p-4" data-testid="cal-warnings" data-count={warnings.length}>
            <h3 className="font-sans text-sm font-bold">{t("calendar.warnings")}</h3>
            {warnings.length === 0 ? (
              <p className="mt-1 text-sm text-muted">{t("calendar.warnings.none")}</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {/* نفس الملاحظة لنفس العضلة تتكرر بين أزواج أيام مختلفة: نعرض النص مرة واحدة. */}
                {warnings
                  .filter((w, i) => warnings.findIndex((o) => o.reason.key === w.reason.key && o.reason.vars?.muscle === w.reason.vars?.muscle) === i)
                  .map((w, i) => (
                  <li key={i}>
                    <ReasonLine reason={w.reason} resolve={{ names: dayNames, dates: slotDates }} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(hasOverride || hasCustomAll) && !pastWeek && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Tag tone="info">{t(hasOverride ? "calendar.custom.week" : "calendar.custom.all")}</Tag>
              <Button variant="ghost" size="md" iconStart={<RotateCcw />} onClick={() => void reset()} disabled={busy} data-testid="cal-reset">
                {t("calendar.reset")}
              </Button>
            </div>
          )}

          {isCurrent && (
            <div className="mt-4">
              <ButtonLink href="/" variant="secondary" size="md">
                {t("calendar.open.today")}
              </ButtonLink>
            </div>
          )}
        </section>
      ) : (
        <section aria-labelledby="month-title">
          <div className="flex items-center justify-between gap-2">
            <IconButton label={t("calendar.month.prev")} icon={<ChevronRight className="ltr:-scale-x-100" />} onClick={() => setMonth((m) => addMonths(m, -1))} data-testid="month-prev" />
            <h2 id="month-title" className="font-display text-lg font-bold" data-testid="month-title">
              {monthTitle}
            </h2>
            <IconButton label={t("calendar.month.next")} icon={<ChevronLeft className="ltr:-scale-x-100" />} onClick={() => setMonth((m) => addMonths(m, 1))} data-testid="month-next" />
          </div>
          <p className="mt-1 text-center text-sm text-muted" data-testid="month-summary" data-planned={summary.planned} data-done={summary.done} data-missed={summary.missed}>
            {t("calendar.month.summary", summary)}
          </p>

          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted" aria-hidden="true">
            {grid[0].map((d) => (
              <span key={d}>{weekdayShort(d)}</span>
            ))}
          </div>
          <ol className="mt-1 grid grid-cols-7 gap-1" data-testid="month-grid">
            {monthDays.map((d) => {
              const outsideMonth = !inMonth(d.date);
              const label = t("calendar.day.label", { date: longDate(d.date), name: d.week === null ? t(STATE_LABEL.outside) : dayName(d.dayId), state: t(STATE_LABEL[d.state]) });
              const content = (
                <>
                  <span className={cn("text-sm font-medium", d.date === today && "font-extrabold")}>
                    <Num value={Number(d.date.slice(8))} />
                  </span>
                  <StateMark state={d.state} className="size-5" />
                </>
              );
              const cls = cn(
                "flex min-h-touch-lg w-full flex-col items-center justify-center gap-0.5 rounded-lg border",
                d.date === today ? "border-fg" : "border-transparent",
                outsideMonth && "opacity-40",
                d.week !== null && "bg-surface",
              );
              return (
                <li key={d.date} data-date={d.date} data-state={d.state}>
                  {d.week !== null ? (
                    <button
                      type="button"
                      aria-label={label}
                      className={cn(cls, "transition-ui hover:border-border-strong active:scale-[0.97]")}
                      onClick={() => {
                        setWeek(d.week as number);
                        setView("week");
                      }}
                    >
                      {content}
                    </button>
                  ) : (
                    <span className={cls} role="img" aria-label={label}>
                      {content}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-4" aria-label={t("calendar.legend")} role="group">
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
              {(["done", "missed", "today", "upcoming", "rest"] as const).map((s) => (
                <li key={s} className="flex items-center gap-1.5">
                  <StateMark state={s} className="size-5" />
                  {t(STATE_LABEL[s])}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <Sheet open={placeAt !== null} onClose={() => setPlaceAt(null)} title={placeAt !== null ? t("calendar.place.title", { date: longDate(plan.days[placeAt].date) }) : ""} description={t("calendar.place.body")}>
        <ul className="flex flex-col gap-2">
          {missing.map((id) => (
            <li key={id}>
              <Button
                variant="secondary"
                fullWidth
                onClick={() => {
                  if (placeAt === null) return;
                  const next = placeDay(order, placeAt, id);
                  setPlaceAt(null);
                  if (next) void persist(next);
                }}
                data-testid={`cal-place-day-${id}`}
              >
                {dayName(id)}
              </Button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

export function CalendarScreen() {
  const { t } = useT();
  const userId = useUserId();
  const today = useToday();
  const active = useActiveProgram(userId);

  return (
    <div className="mx-auto max-w-2xl" data-testid="calendar-screen">
      <PageHeader title={t("calendar.title")}>
        <p className="mt-1 text-muted">{t("calendar.subtitle")}</p>
      </PageHeader>
      {active === undefined || !today ? (
        <SkeletonGroup>
          <Skeleton className="h-64 w-full rounded-xl" />
        </SkeletonGroup>
      ) : active === null || !active.record.startedOn ? (
        <EmptyState icon={<CalendarRange />} title={t("calendar.empty.title")} body={t("calendar.empty.body")} action={<ButtonLink href="/">{t("calendar.empty.action")}</ButtonLink>} />
      ) : (
        <Body key={active.record.id + active.record.startedOn} active={active} today={today} userId={userId} />
      )}
    </div>
  );
}
