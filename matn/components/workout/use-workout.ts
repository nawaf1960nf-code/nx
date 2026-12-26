"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRepo } from "@/lib/db";
import { useActiveSession, useSessionSets } from "@/lib/db/hooks";
import type { SetLog, Unit, UserSettings, WorkoutSession } from "@/lib/domain/types";
import { loadExerciseLibrary } from "@/lib/exercises";
import { getProgram, resolveDay } from "@/lib/programs";
import { useSettings } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { DEFAULT_PREFS, WORKOUT_EXTRA_KEY, workoutPrefs, type WorkoutPrefs } from "@/lib/workout/entry";
import { NO_ADJUST, buildSteps, firstIncompleteStep, type ExerciseFacts, type PlanSourceDay, type PlanStep } from "@/lib/workout/plan";
import { collectFacts } from "@/lib/workout/session";
import { setSoundEnabled } from "@/lib/workout/sound";
import { INITIAL_UI, loadPlan, loadUi, savePlan, saveUi, type SessionPlan, type WorkoutUi } from "@/lib/workout/store";

export interface Workout {
  status: "loading" | "none" | "broken" | "ready";
  userId: string;
  session: WorkoutSession | null;
  sets: SetLog[];
  plan: SessionPlan | null;
  steps: PlanStep[];
  ui: WorkoutUi;
  unit: Unit;
  settings: UserSettings | undefined;
  prefs: WorkoutPrefs;
  facts: (id: string) => ExerciseFacts | undefined;
  /** يعدّل حالة الشاشة ويحفظها فورًا. */
  setUi: (update: (ui: WorkoutUi) => WorkoutUi) => void;
  setPlan: (update: (plan: SessionPlan) => SessionPlan) => void;
  savePrefs: (patch: Partial<WorkoutPrefs>) => void;
}

/** يحاول إعادة بناء الخطة من البرنامج إذا ضاعت اللقطة (جلسة بدأت على جهاز آخر مثلًا). */
async function rebuildPlan(session: WorkoutSession): Promise<SessionPlan | null> {
  if (!session.programId || !session.dayId) return null;
  const program = getProgram(session.programId);
  if (!program) return null;
  const resolved = resolveDay(program, session.dayId, session.weekIndex ?? 1);
  if (!resolved) return null;
  const day = JSON.parse(JSON.stringify(resolved)) as PlanSourceDay;
  const library = await loadExerciseLibrary();
  return {
    version: 1,
    sessionId: session.id,
    day,
    source: "program",
    programId: session.programId,
    week: session.weekIndex,
    adjust: NO_ADJUST,
    readiness: session.readiness,
    swaps: {},
    stationWeights: {},
    facts: collectFacts(day, library),
  };
}

/** مصدر واحد لحالة شاشة التمرين: الجلسة والمجموعات من القاعدة (حية)، والخطة وحالة الشاشة من meta. */
export function useWorkout(): Workout {
  const userId = useUserId();
  const session = useActiveSession(userId);
  const liveSets = useSessionSets(session?.id);
  const settings = useSettings();
  const [plan, setPlanState] = useState<SessionPlan | null>(null);
  const [ui, setUiState] = useState<WorkoutUi>(INITIAL_UI);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const sessionId = session?.id ?? null;

  const uiRef = useRef(ui);
  const planRef = useRef(plan);
  const sessionRef = useRef<WorkoutSession | null>(null);
  useEffect(() => {
    sessionRef.current = session ?? null;
  }, [session]);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      let p = await loadPlan(sessionId);
      if (!p && sessionRef.current) {
        p = await rebuildPlan(sessionRef.current).catch(() => null);
        if (p) await savePlan(p);
      }
      const storedUi = await loadUi(sessionId);
      if (cancelled) return;
      if (!p) {
        setBroken(true);
        setLoaded(sessionId);
        return;
      }
      let nextUi = storedUi ?? INITIAL_UI;
      if (!storedUi) {
        // لا موضع محفوظ: نرجع لأول تمرين لم يكتمل حسب المجموعات المسجلة.
        const sets = await getRepo().getSessionSets(sessionId);
        if (sets.length > 0) {
          const steps = buildSteps(p.day, { swaps: p.swaps, adjust: p.adjust, lookup: (id) => p!.facts[id] });
          nextUi = { ...INITIAL_UI, phase: "work", stepIndex: firstIncompleteStep(steps, sets) };
        }
      }
      planRef.current = p;
      uiRef.current = nextUi;
      setPlanState(p);
      setUiState(nextUi);
      setBroken(false);
      setLoaded(sessionId);
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // مؤقت الراحة يظهر في كل تبويب مفتوح على نفس الجلسة: التبويب الذي يغيّره يبلّغ البقية.
  const channelRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (!sessionId || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(`matn-workout-${sessionId}`);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent<{ type?: string; rest?: WorkoutUi["rest"] }>) => {
      if (event.data?.type !== "rest") return;
      const rest = event.data.rest ?? null;
      // حالة العرض فقط: التبويب المرسل هو من حفظها، فلا نكتب ولا نعيد الإرسال.
      const next = { ...uiRef.current, rest };
      uiRef.current = next;
      setUiState(next);
    };
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [sessionId]);

  const setUi = useCallback(
    (update: (ui: WorkoutUi) => WorkoutUi) => {
      const prev = uiRef.current;
      const next = update(prev);
      if (next === prev) return;
      uiRef.current = next;
      setUiState(next);
      if (sessionId) void saveUi(sessionId, next).catch(() => {});
      if (next.rest !== prev.rest) {
        try {
          channelRef.current?.postMessage({ type: "rest", rest: next.rest });
        } catch {
          /* قناة مغلقة: التبويب الآخر يقرأ الحالة المحفوظة عند فتحه */
        }
      }
    },
    [sessionId],
  );

  const setPlan = useCallback((update: (plan: SessionPlan) => SessionPlan) => {
    if (!planRef.current) return;
    const next = update(planRef.current);
    planRef.current = next;
    setPlanState(next);
    void savePlan(next).catch(() => {});
  }, []);

  const prefs = useMemo(() => (settings ? workoutPrefs(settings) : DEFAULT_PREFS), [settings]);
  useEffect(() => {
    setSoundEnabled(prefs.sound);
  }, [prefs.sound]);

  const savePrefs = useCallback(
    (patch: Partial<WorkoutPrefs>) => {
      void (async () => {
        const repo = getRepo();
        const current = await repo.getSettings(userId);
        const merged = { ...workoutPrefs(current), ...patch };
        await repo.saveSettings(userId, { extra: { ...current.extra, [WORKOUT_EXTRA_KEY]: merged } });
      })().catch(() => {});
    },
    [userId],
  );

  const facts = useCallback((id: string) => plan?.facts[id], [plan]);
  const steps = useMemo(() => (plan ? buildSteps(plan.day, { swaps: plan.swaps, adjust: plan.adjust, lookup: (id) => plan.facts[id] }) : []), [plan]);

  const ready = session !== undefined && (session === null || (loaded === session.id && liveSets !== undefined));
  const status: Workout["status"] = !ready ? "loading" : session === null ? "none" : broken || !plan ? "broken" : "ready";

  return {
    status,
    userId,
    session: session ?? null,
    sets: liveSets ?? [],
    plan,
    steps,
    ui,
    unit: settings?.unit ?? "kg",
    settings,
    prefs,
    facts,
    setUi,
    setPlan,
    savePrefs,
  };
}

/** يحفظ مسودة الجلسة (أين كان المستخدم وما كتبه) عبر lib/db. */
export function saveSessionDraft(userId: string, sessionId: string, draft: { exerciseId: string | null; itemId: string | null; setIndex: number | null; weightText: string; repsText: string }): void {
  void getRepo()
    .saveDraft(userId, { sessionId, ...draft })
    .catch(() => {});
}
