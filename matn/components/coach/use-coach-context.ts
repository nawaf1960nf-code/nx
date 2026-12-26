"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import type { CoachContext, CoachItem, CoachToday } from "@/lib/coach/answer";
import { missedWeeksBefore, planWithCalendar, suggestReschedule } from "@/lib/coach/schedule";
import { getRepo } from "@/lib/db";
import { useActiveSession } from "@/lib/db/hooks";
import type { Joint, Localized } from "@/lib/domain/types";
import { assessReadiness, planForInjury } from "@/lib/engine";
import { applyModes, displayDuration, shortenDay, travelDay } from "@/lib/modes/apply";
import { SHORT_MINUTES, type ShortMinutes } from "@/lib/modes/state";
import { dayTotals } from "@/lib/nutrition/log";
import { buildTargets, readPrefs } from "@/lib/nutrition/targets";
import { ENGINE_GOAL } from "@/lib/onboarding/recommend";
import { ageOf } from "@/lib/onboarding/safety";
import { useOnboardingProfile } from "@/lib/onboarding/store";
import {
  bodyTrend,
  buildDeload,
  buildExerciseProgress,
  buildOverview,
  frameFor,
  inferPrescription,
  latestBodyWeightG,
  listExerciseContexts,
  plateauFor,
  type ToLocalDate,
} from "@/lib/progress";
import { useSettings } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { localDate } from "@/lib/workout/dates";
import { loadSettingsFor } from "@/lib/workout/entry";
import { NO_ADJUST, buildSteps, stepItems, summarizeSteps, type ExerciseFacts, type PlanSourceDay } from "@/lib/workout/plan";
import { dayStatuses, useActiveProgram, useToday } from "@/lib/workout/program-state";
import { suggestToday } from "@/lib/workout/suggest";
import { programRef, useCalendarState, useInjuries, useLibrary, useModes, useUserLevel } from "./hooks";

const toLocalDate: ToLocalDate = (at) => localDate(new Date(at));

/**
 * كل ما يحتاجه المدرب ليجاوب، من القاعدة المحلية ومحرك المدرب فقط.
 * undefined أثناء التحميل. لا يوجد هنا أي رقم ليس مصدره سجل المستخدم أو المحرك.
 */
export function useCoachContext(): CoachContext | undefined {
  const userId = useUserId();
  const today = useToday();
  const settings = useSettings();
  const profile = useOnboardingProfile();
  const active = useActiveProgram(userId);
  const calendar = useCalendarState(active?.record.id ?? null);
  const modes = useModes();
  const library = useLibrary();
  const injuries = useInjuries();
  const level = useUserLevel();
  const activeSession = useActiveSession(userId);
  const sessions = useLiveQuery(() => getRepo().listRecords("sessions", userId), [userId], undefined);
  const sets = useLiveQuery(() => getRepo().listRecords("sets", userId), [userId], undefined);
  const bodyMetrics = useLiveQuery(() => getRepo().listRecords("bodyMetrics", userId), [userId], undefined);
  const readinessLogs = useLiveQuery(() => getRepo().listRecords("readinessLogs", userId), [userId], undefined);
  const nutritionLogs = useLiveQuery(() => getRepo().listRecords("nutritionLogs", userId), [userId], undefined);

  return useMemo(() => {
    if (!today || settings === undefined || profile === undefined || active === undefined || calendar === undefined || modes === undefined || level === undefined) return undefined;
    if (!library || activeSession === undefined || !sessions || !sets || !bodyMetrics || !readinessLogs || !nutritionLogs) return undefined;

    const unit = settings.unit;
    const bodyWeightG = latestBodyWeightG(bodyMetrics) ?? profile?.weightG ?? null;
    const nameOf = (id: string): Localized => library.get(id)?.name ?? { ar: id, en: id };
    const lookup = (id: string): ExerciseFacts | undefined => library.get(id);
    const pool = library.all();
    const contexts = listExerciseContexts(sets);

    let plan: CoachToday | null = null;
    let reschedule: CoachContext["reschedule"] = null;
    let missedWeeks = 0;
    let deload: CoachContext["deload"] = null;
    let shortPreview: CoachContext["shortPreview"] = null;
    let travelPreview: CoachContext["travelPreview"] = null;
    let baseDay: PlanSourceDay | null = null;
    let effectiveDay: PlanSourceDay | null = null;
    let progress: CoachContext["progress"] = null;

    if (active) {
      const ref = programRef(active);
      const { now, plan: week } = planWithCalendar(ref, today, calendar);
      const statuses = dayStatuses(week, today, sessions);
      const todayIndex = Math.min(Math.max(now.dayIndex, 0), 6);
      const slot = week.days[todayIndex];
      const isActive = now.status === "active";
      baseDay = isActive ? slot.day : null;
      const result = baseDay ? applyModes({ day: baseDay, state: modes, today, pool, injuries }) : null;
      effectiveDay = result?.day ?? null;
      const readinessLog = readinessLogs.filter((r) => r.date === today && r.deletedAt === null).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
      const readiness = readinessLog ? assessReadiness(readinessLog.readiness) : null;
      const loadFactor = Math.min(result?.adjust.loadFactor ?? 1, readiness?.loadFactor ?? 1);

      let items: CoachItem[] = [];
      let exercises = 0;
      let setCount = 0;
      if (effectiveDay && baseDay) {
        const steps = buildSteps(effectiveDay, { adjust: result?.adjust ?? NO_ADJUST, lookup });
        const summary = summarizeSteps(steps);
        exercises = summary.exercises;
        setCount = summary.sets;
        const originalById = new Map(baseDay.blocks.flatMap((b) => b.items.map((it) => [it.id, it.exerciseId] as const)));
        items = stepItems(steps).map((item) => {
          const facts = library.get(item.exerciseId);
          const loadType = facts?.loadType ?? "machine";
          const ctx = contexts.find((c) => c.exerciseId === item.exerciseId);
          const last = ctx ? (buildExerciseProgress(sets, ctx, toLocalDate, { bodyWeightG }).recent[0]?.sets ?? null) : null;
          const suggestion = last ? suggestToday({ item, loadType, lastSets: last, loadFactor, settings: loadSettingsFor(loadType, unit) }) : null;
          const taken = new Set(stepItems(steps).map((i) => i.exerciseId));
          const altIds = [...item.alternativeIds, ...library.alternativesFor(item.exerciseId, undefined, 6).map((e) => e.id)];
          const alternatives = [...new Set(altIds)]
            .filter((id) => library.has(id) && !taken.has(id))
            .slice(0, 4)
            .map((id) => ({ id, name: nameOf(id) }));
          const originalId = originalById.get(item.id);
          const userSwapped = modes.swaps[item.id] !== undefined && originalId !== undefined && originalId !== item.exerciseId;
          return { itemId: item.id, exerciseId: item.exerciseId, name: item.name, swappedFrom: userSwapped ? nameOf(originalId) : null, suggestion, alternatives };
        });
      }

      const upcoming = week.days.find((d, i) => i > todayIndex && d.day !== null);
      const nextDeload = active.program.phases.filter((p) => p.deload && p.weekTo >= week.week).sort((a, b) => a.weekFrom - b.weekFrom)[0];
      plan = {
        status: now.status === "active" ? "active" : now.status === "finished" ? "finished" : "not_started",
        startsOn: ref.startedOn,
        week: week.week,
        totalWeeks: active.program.weeks,
        isDeload: week.isDeload,
        dayName: effectiveDay ? effectiveDay.name : null,
        doneToday: statuses[todayIndex] === "done",
        exercises,
        sets: setCount,
        minutes: baseDay && effectiveDay ? displayDuration(baseDay, effectiveDay, result?.notes) : null,
        items,
        modeNotes: result?.notes ?? [],
        readiness,
        next: upcoming?.day ? { name: upcoming.day.name, date: upcoming.date } : null,
        nextDeloadWeek: nextDeload ? Math.max(nextDeload.weekFrom, week.week) : null,
      };

      if (isActive) {
        const r = suggestReschedule(active.program, week.order, statuses, todayIndex);
        if (r) {
          const dayNames: Record<string, Localized> = {};
          for (const d of active.program.days) dayNames[d.id] = d.name;
          reschedule = { ...r, weekNumber: week.week, slotDates: week.days.map((d) => d.date), dayNames };
        }
        missedWeeks = missedWeeksBefore({ startedOn: ref.startedOn, today, totalWeeks: active.program.weeks, sessions, toLocalDate });
      }

      const plannedPerWeek = week.days.filter((d) => d.day !== null).length;
      const frame = frameFor({ startedOn: ref.startedOn, plannedPerWeek }, today);
      const deloadWeekIndexes = active.program.phases.filter((p) => p.deload).flatMap((p) => Array.from({ length: p.weekTo - p.weekFrom + 1 }, (_, i) => p.weekFrom - 1 + i));
      deload = buildDeload({ today, frame, deloadWeekIndexes, sessions, sets, readinessLogs, toLocalDate, bodyWeightG }).decision;
      const overview = buildOverview({ today, frame, sessions, sets, exercises: pool, level: level.level ?? active.program.level, toLocalDate, bodyWeightG, prLimit: 3 });
      if (overview.hasData) progress = { sessions: overview.totalSessions, streakWeeks: overview.streak?.current ?? null, adherencePct: overview.adherence === null ? null : Math.round(overview.adherence * 100), prs: overview.prTotal };

      if (baseDay) {
        const preview = {} as Record<ShortMinutes, { minutes: number; cutSets: number; removed: number; changed: boolean }>;
        const swapped = applyModes({ day: baseDay, state: { ...modes, shortTime: { ...modes.shortTime, on: false } }, today, pool, injuries }).day;
        for (const m of SHORT_MINUTES) {
          const s = shortenDay(swapped, m);
          preview[m] = { minutes: s.minutes, cutSets: s.cutSets, removed: s.removedItemIds.length, changed: s.changed };
        }
        shortPreview = preview;
        const t = travelDay(baseDay, modes.travel.kit, pool, injuries);
        travelPreview = { swapped: t.swaps.filter((s) => s.to !== null).length, removed: t.swaps.filter((s) => s.to === null).length };
      }
    } else if (sessions.some((s) => s.status === "done" && s.deletedAt === null)) {
      const overview = buildOverview({ today, frame: frameFor(null, today), sessions, sets, exercises: pool, level: level.level ?? "beginner", toLocalDate, bodyWeightG, prLimit: 3 });
      if (overview.hasData) progress = { sessions: overview.totalSessions, streakWeeks: null, adherencePct: null, prs: overview.prTotal };
    }

    // الثبات: لكل تمرين له سجل، بوصفة البرنامج إن كان في تمرين اليوم وإلا من آخر جلسة.
    const plateaus: CoachContext["plateaus"] = [];
    let plateauChecked = 0;
    const seen = new Set<string>();
    for (const c of contexts.slice(0, 40)) {
      if (seen.has(c.exerciseId)) continue;
      seen.add(c.exerciseId);
      const p = buildExerciseProgress(sets, c, toLocalDate, { bodyWeightG });
      if (p.weeklyBest.length < 3 || !p.recent[0]) continue;
      plateauChecked += 1;
      const result = plateauFor(p, { prescription: inferPrescription(p.recent[0].sets), settings: loadSettingsFor(c.loadType, unit), alternativeIds: library.get(c.exerciseId)?.alternativeIds });
      if (result.plateau) plateaus.push({ exerciseId: c.exerciseId, name: nameOf(c.exerciseId), result });
    }

    const year = Number(today.slice(0, 4));
    const pregnant = profile?.womensHealth === "pregnant" || profile?.womensHealth === "postpartum";
    const nutrition = buildTargets({
      sex: profile?.sex ?? null,
      age: profile ? ageOf(profile, year) : null,
      heightCm: profile?.heightCm ?? null,
      weightG: bodyWeightG,
      goal: ENGINE_GOAL[profile?.goal ?? "general"],
      daysPerWeek: profile?.daysPerWeek ?? null,
      pregnantOrBreastfeeding: pregnant,
      prefs: readPrefs(settings.extra),
    });

    const day = effectiveDay;
    return {
      today,
      sex: profile?.sex ?? null,
      weightG: bodyWeightG,
      hasProgram: active !== null,
      activeSession: Boolean(activeSession),
      plan,
      reschedule,
      missedWeeks,
      plateaus,
      plateauChecked,
      deload,
      weightRate: bodyTrend(bodyMetrics).rate,
      nutrition,
      totals: dayTotals(nutritionLogs, today),
      progress,
      modes,
      level: level.level,
      shortPreview,
      travelPreview,
      injuryPlan: (joints: readonly Joint[]) => {
        if (!day) return null;
        const r = planForInjury({ day, exercises: pool, joints });
        const names: Record<string, Localized> = {};
        for (const s of r.swaps) {
          names[s.exerciseId] = nameOf(s.exerciseId);
          if (s.alternativeId) names[s.alternativeId] = nameOf(s.alternativeId);
        }
        return { swaps: r.swaps, advice: r.advice, names };
      },
      searchExercises: (query: string) => library.search(query).slice(0, 4).map((e) => ({ id: e.id, name: e.name })),
    };
  }, [today, settings, profile, active, calendar, modes, level, library, activeSession, sessions, sets, bodyMetrics, readinessLogs, nutritionLogs, injuries]);
}

