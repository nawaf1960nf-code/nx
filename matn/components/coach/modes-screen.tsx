"use client";

import { BellRing, MoonStar, Plane, Repeat, Timer } from "lucide-react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Chip, Input, SegmentedControl, Skeleton, SkeletonGroup, Toggle, useToast } from "@/components/ui";
import { useText } from "@/components/workout/shared";
import { saveExtra } from "@/lib/coach/extra";
import { planWithCalendar } from "@/lib/coach/schedule";
import type { ISODate } from "@/lib/domain/types";
import { ramadanAdjustment } from "@/lib/engine";
import { useT } from "@/lib/i18n/react";
import { applyModes } from "@/lib/modes/apply";
import { RAMADAN_TIMINGS, SHORT_MINUTES, TRAVEL_KITS, clockToMinutes, minutesToClock, ramadanActive, suggestRamadanRange, type ModesState } from "@/lib/modes/state";
import { NOTIFICATIONS_EXTRA_KEY, type ReminderPrefs } from "@/lib/notifications/schedule";
import { useUserId } from "@/lib/session/user";
import { useActiveProgram, useToday } from "@/lib/workout/program-state";
import { BackLink } from "./back-link";
import { programRef, saveModes, useCalendarState, useInjuries, useLibrary, useModes } from "./hooks";
import { ReasonLine } from "./reason";
import { showSystemNotification, useCapability, useReminderPrefs } from "./reminder";

function ModeSection({ id, icon, children }: { id: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4" data-testid={`mode-${id}`}>
      <div className="flex gap-3">
        <span className="mt-3 hidden size-6 shrink-0 text-muted sm:block [&>svg]:size-full" aria-hidden="true">
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
      </div>
    </section>
  );
}

const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

function ReminderSection({ userId }: { userId: string }) {
  const { t, date } = useT();
  const toast = useToast();
  const prefs = useReminderPrefs();
  const capability = useCapability();
  const [, bump] = useState(0);

  const save = useCallback(
    async (next: ReminderPrefs) => {
      try {
        await saveExtra(userId, NOTIFICATIONS_EXTRA_KEY, next);
      } catch {
        toast.show({ message: t("modes.saveError"), tone: "danger" });
      }
    },
    [userId, toast, t],
  );

  if (!prefs || !capability) return null;
  // 2023-01-01 كان يوم أحد: نستخدمه لأسماء أيام الأسبوع فقط.
  const weekdayName = (d: number) => date(new Date(Date.UTC(2023, 0, 1 + d)), { weekday: "short", timeZone: "UTC" });
  const custom = prefs.weekdays.length > 0;

  const allow = async () => {
    try {
      const result = await Notification.requestPermission();
      bump((n) => n + 1);
      if (result === "granted") await save({ ...prefs, system: true });
      else toast.show({ message: t("remind.allow.denied") });
    } catch {
      toast.show({ message: t("remind.allow.denied") });
    }
  };

  const test = async () => {
    const sent = capability.systemActive && prefs.system ? await showSystemNotification(t("remind.banner.title"), t("remind.banner.bodyPlain")) : false;
    if (!sent) toast.show({ message: `${t("remind.banner.title")}: ${t("remind.banner.bodyPlain")}` });
  };

  return (
    <ModeSection id="reminder" icon={<BellRing />}>
      <Toggle label={t("remind.toggle")} hint={t("remind.hint")} checked={prefs.on} onChange={(on) => void save({ ...prefs, on })} />
      {prefs.on && (
        <>
          <Input
            label={t("remind.time")}
            type="time"
            value={minutesToClock(prefs.timeMin)}
            onChange={(e) => {
              const m = clockToMinutes(e.target.value);
              if (m !== null) void save({ ...prefs, timeMin: m });
            }}
            data-testid="remind-time"
          />
          <SegmentedControl
            label={t("remind.days")}
            options={[
              { value: "program", label: t("remind.days.program") },
              { value: "custom", label: t("remind.days.custom") },
            ]}
            value={custom ? "custom" : "program"}
            onChange={(v) => void save({ ...prefs, weekdays: v === "custom" ? [new Date().getDay()] : [] })}
          />
          {custom && (
            <div role="group" aria-label={t("remind.days.pick")} className="flex flex-wrap gap-2">
              {WEEK_ORDER.map((d) => {
                const selected = prefs.weekdays.includes(d);
                return (
                  <Chip
                    key={d}
                    selected={selected}
                    aria-pressed={selected}
                    onClick={() => {
                      const next = selected ? prefs.weekdays.filter((x) => x !== d) : [...prefs.weekdays, d].sort((a, b) => a - b);
                      // آخر يوم لا يُزال: قائمة فارغة تعني «أيام البرنامج»، وهذا له خياره فوق.
                      if (next.length > 0) void save({ ...prefs, weekdays: next });
                    }}
                  >
                    {weekdayName(d)}
                  </Chip>
                );
              })}
            </div>
          )}

          <div className="rounded-lg bg-sunken p-3 text-sm" data-testid="remind-works" data-system={capability.system} data-permission={capability.permission ?? "none"}>
            <h3 className="font-sans text-sm font-bold">{t("remind.works.title")}</h3>
            <ul className="mt-1 flex list-disc flex-col gap-1 ps-5 text-muted">
              <li>{t("remind.works.inApp")}</li>
              {capability.system === "needs_install" && <li>{t("remind.works.system.install")}</li>}
              {capability.system === "available" && (
                <li>{t(capability.permission === "granted" ? "remind.works.system.on" : capability.permission === "denied" ? "remind.works.system.denied" : "remind.works.system.ask")}</li>
              )}
              <li>{t("remind.works.closed")}</li>
            </ul>
          </div>

          {capability.systemActive && <Toggle label={t("remind.allow")} checked={prefs.system} onChange={(system) => void save({ ...prefs, system })} />}
          <div className="flex flex-wrap gap-2">
            {capability.canAsk && (
              <Button variant="secondary" size="md" onClick={() => void allow()} data-testid="remind-allow">
                {t("remind.allow")}
              </Button>
            )}
            <Button variant="ghost" size="md" onClick={() => void test()} data-testid="remind-test">
              {t("remind.test")}
            </Button>
          </div>
        </>
      )}
    </ModeSection>
  );
}

export function ModesScreen() {
  const { t } = useT();
  const text = useText();
  const toast = useToast();
  const userId = useUserId();
  const today = useToday();
  const modes = useModes();
  const active = useActiveProgram(userId);
  const calendar = useCalendarState(active?.record.id ?? null);
  const library = useLibrary();
  const injuries = useInjuries();

  const save = useCallback(
    async (next: ModesState) => {
      try {
        await saveModes(userId, next);
      } catch {
        toast.show({ message: t("modes.saveError"), tone: "danger" });
      }
    },
    [userId, toast, t],
  );

  const todayDay = useMemo(() => {
    if (!active || !today || !calendar) return null;
    const { now, plan } = planWithCalendar(programRef(active), today, calendar);
    return now.status === "active" ? (plan.days[now.dayIndex]?.day ?? null) : null;
  }, [active, today, calendar]);

  const effect = useMemo(() => (todayDay && modes && library && today ? applyModes({ day: todayDay, state: modes, today, pool: library.all(), injuries }) : null), [todayDay, modes, library, today, injuries]);

  if (!modes || !today || active === undefined) {
    return (
      <SkeletonGroup>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="mt-4 h-40 w-full rounded-xl" />
      </SkeletonGroup>
    );
  }

  const r = modes.ramadan;
  const rangeInvalid = r.from !== null && r.to !== null && r.to < r.from;
  const ramadanOn = ramadanActive(modes, today);
  const adj = ramadanAdjustment({ timing: r.timing, ...(r.iftarMin !== null ? { iftarMin: r.iftarMin } : {}), ...(r.fajrMin !== null ? { fajrMin: r.fajrMin } : {}) });
  const travelNote = effect?.notes.find((n) => n.mode === "travel");
  const shortNote = effect?.notes.find((n) => n.mode === "short");
  const swapNote = effect?.notes.find((n) => n.mode === "swap");
  const swapCount = Object.keys(modes.swaps).length;

  const suggest = () => {
    const range = suggestRamadanRange(today);
    if (range) void save({ ...modes, ramadan: { ...r, from: range.from, to: range.to } });
  };
  const canSuggest = suggestRamadanRange(today) !== null;

  return (
    <div className="mx-auto max-w-2xl" data-testid="modes-screen">
      <BackLink href="/coach" label={t("nav.coach")} />
      <PageHeader title={t("modes.title")}>
        <p className="mt-1 text-muted">{t("modes.subtitle")}</p>
      </PageHeader>

      {!active ? <p className="mb-4 rounded-lg bg-sunken p-3 text-sm text-muted">{t("modes.noProgram")}</p> : !todayDay ? <p className="mb-4 rounded-lg bg-sunken p-3 text-sm text-muted">{t("modes.noDay")}</p> : null}

      <div className="flex flex-col gap-4">
        <ModeSection id="ramadan" icon={<MoonStar />}>
          <Toggle label={t("modes.ramadan.title")} hint={t("modes.ramadan.hint")} checked={r.on} onChange={(on) => void save({ ...modes, ramadan: { ...r, on } })} />
          {r.on && (
            <>
              <SegmentedControl
                label={t("modes.ramadan.timing")}
                options={RAMADAN_TIMINGS.map((value) => ({ value, label: t(`modes.ramadan.timing.${value}`) }))}
                value={r.timing}
                onChange={(timing) => void save({ ...modes, ramadan: { ...r, timing } })}
              />
              <ReasonLine reason={adj.reason} />
              {adj.suggestedStartMin !== null && <p className="text-sm text-muted">{t("modes.ramadan.start", { time: minutesToClock(adj.suggestedStartMin) })}</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input label={t("modes.ramadan.from")} type="date" value={r.from ?? ""} onChange={(e) => void save({ ...modes, ramadan: { ...r, from: (e.target.value || null) as ISODate | null } })} data-testid="ramadan-from" />
                <Input
                  label={t("modes.ramadan.to")}
                  type="date"
                  value={r.to ?? ""}
                  error={rangeInvalid ? t("modes.ramadan.range.invalid") : undefined}
                  onChange={(e) => void save({ ...modes, ramadan: { ...r, to: (e.target.value || null) as ISODate | null } })}
                  data-testid="ramadan-to"
                />
              </div>
              <p className="text-sm text-muted">{t("modes.ramadan.range.hint")}</p>
              {canSuggest && (
                <div>
                  <Button variant="secondary" size="md" onClick={suggest} data-testid="ramadan-suggest">
                    {t("modes.ramadan.suggest")}
                  </Button>
                  <p className="mt-1 text-sm text-muted">{t("modes.ramadan.suggested")}</p>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input label={t("modes.ramadan.iftar")} type="time" value={r.iftarMin !== null ? minutesToClock(r.iftarMin) : ""} onChange={(e) => void save({ ...modes, ramadan: { ...r, iftarMin: clockToMinutes(e.target.value) } })} />
                <Input label={t("modes.ramadan.fajr")} type="time" value={r.fajrMin !== null ? minutesToClock(r.fajrMin) : ""} onChange={(e) => void save({ ...modes, ramadan: { ...r, fajrMin: clockToMinutes(e.target.value) } })} />
              </div>
              <p className="text-sm text-muted">{t("modes.ramadan.times.hint")}</p>
              <p className="text-sm text-muted">{t("modes.ramadan.hydration")}</p>
              {!ramadanOn && !rangeInvalid && (
                <p className="text-sm font-medium" data-testid="ramadan-inactive">
                  {t("modes.ramadan.inactive")}
                </p>
              )}
            </>
          )}
        </ModeSection>

        <ModeSection id="travel" icon={<Plane />}>
          <Toggle label={t("modes.travel.title")} hint={t("modes.travel.hint")} checked={modes.travel.on} onChange={(on) => void save({ ...modes, travel: { ...modes.travel, on } })} />
          {modes.travel.on && (
            <>
              <SegmentedControl
                label={t("modes.travel.kit")}
                options={TRAVEL_KITS.map((value) => ({ value, label: t(`modes.travel.kit.${value}`) }))}
                value={modes.travel.kit}
                onChange={(kit) => void save({ ...modes, travel: { ...modes.travel, kit } })}
              />
              {travelNote?.mode === "travel" && (
                <div data-testid="travel-swaps">
                  <h3 className="font-sans text-sm font-bold">{t("modes.travel.swaps.title")}</h3>
                  {travelNote.swaps.length === 0 ? (
                    <p className="mt-1 text-sm text-muted">{t("modes.travel.none")}</p>
                  ) : (
                    <ul className="mt-1 flex flex-col gap-1 text-sm text-muted">
                      {travelNote.swaps.map((s) => (
                        <li key={s.itemId}>{s.to ? t("modes.travel.swap", { to: text(s.to), from: text(s.from) }) : t("modes.travel.removed", { from: text(s.from) })}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </ModeSection>

        <ModeSection id="short" icon={<Timer />}>
          <Toggle
            label={t("modes.short.title")}
            hint={t("modes.short.hint")}
            checked={modes.shortTime.on && (modes.shortTime.onlyDate === null || modes.shortTime.onlyDate === today)}
            onChange={(on) => void save({ ...modes, shortTime: { ...modes.shortTime, on, onlyDate: null } })}
          />
          {modes.shortTime.on && (modes.shortTime.onlyDate === null || modes.shortTime.onlyDate === today) && (
            <>
              <SegmentedControl
                label={t("modes.short.minutes")}
                options={SHORT_MINUTES.map((value) => ({ value, label: t("modes.short.option", { minutes: value }) }))}
                value={modes.shortTime.minutes}
                onChange={(minutes) => void save({ ...modes, shortTime: { ...modes.shortTime, minutes } })}
              />
              {modes.shortTime.onlyDate === today && <p className="text-sm text-muted">{t("modes.short.todayOnly")}</p>}
              {shortNote?.mode === "short" && (
                <p className="text-sm text-muted" data-testid="short-result">
                  {shortNote.cutSets === 0 && shortNote.removed === 0
                    ? t("modes.short.same")
                    : shortNote.fits
                      ? t("modes.short.result", { minutes: shortNote.minutes, cut: shortNote.cutSets, removed: shortNote.removed })
                      : t("modes.short.over", { minutes: shortNote.minutes })}
                </p>
              )}
            </>
          )}
        </ModeSection>

        {swapCount > 0 && (
          <ModeSection id="swaps" icon={<Repeat />}>
            <div>
              <h2 className="font-sans text-base font-bold">{t("modes.swaps.title")}</h2>
              <p className="text-sm text-muted">{t("modes.swaps.hint")}</p>
            </div>
            <ul className="flex flex-col gap-2">
              {Object.entries(modes.swaps).map(([itemId, toId]) => {
                const applied = swapNote?.mode === "swap" ? swapNote.applied.find((a) => a.itemId === itemId) : undefined;
                const name = applied ? text(applied.to) : text(library?.get(toId)?.name ?? { ar: toId, en: toId });
                return (
                  <li key={itemId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0">{applied ? t("modes.travel.swap", { to: name, from: text(applied.from) }) : name}</span>
                    <Button
                      variant="secondary"
                      size="md"
                      aria-label={t("modes.swaps.restore", { name })}
                      onClick={() => {
                        const swaps = { ...modes.swaps };
                        delete swaps[itemId];
                        void save({ ...modes, swaps });
                      }}
                    >
                      {t("modes.swaps.restoreShort")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </ModeSection>
        )}

        <ReminderSection userId={userId} />
      </div>
    </div>
  );
}
