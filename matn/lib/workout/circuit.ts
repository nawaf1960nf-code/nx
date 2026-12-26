/**
 * آلة حالات الدائرة: جاهز ← جولة تجري ← راحة بين الجولات ← ... ← انتهت.
 * الحالة تُحفظ مع الجلسة، والأزمنة كلها من طوابع زمنية. دوال صافية.
 */

export type CircuitPhase = "idle" | "running" | "resting" | "done";

export interface CircuitState {
  phase: CircuitPhase;
  /** الجولة الحالية 1-based (في الراحة: الجولة القادمة). */
  round: number;
  totalRounds: number;
  /** بداية الجولة الجارية (ms). */
  roundStartedAt: number | null;
  /** بداية الراحة ومدتها. */
  restStartedAt: number | null;
  restSec: number;
  /** أزمنة الجولات المنجزة بالثواني. */
  roundTimes: number[];
}

export type CircuitEvent =
  | { type: "start"; at: number }
  | { type: "finishRound"; at: number; restSec: number }
  | { type: "skipRest"; at: number }
  | { type: "addRest"; sec: number }
  | { type: "cancelRound" }
  | { type: "setRounds"; total: number };

export function initialCircuit(totalRounds: number, roundsDone = 0, roundTimes: number[] = []): CircuitState {
  const done = roundsDone >= totalRounds;
  return {
    phase: done ? "done" : "idle",
    round: Math.min(totalRounds, roundsDone + 1),
    totalRounds,
    roundStartedAt: null,
    restStartedAt: null,
    restSec: 0,
    roundTimes,
  };
}

export function circuitReduce(state: CircuitState, event: CircuitEvent): CircuitState {
  switch (event.type) {
    case "start": {
      if (state.phase === "done" || state.phase === "running") return state;
      return { ...state, phase: "running", roundStartedAt: event.at, restStartedAt: null };
    }
    case "finishRound": {
      if (state.phase !== "running" || state.roundStartedAt === null) return state;
      const seconds = Math.max(1, Math.round((event.at - state.roundStartedAt) / 1000));
      const roundTimes = [...state.roundTimes, seconds];
      if (state.round >= state.totalRounds) {
        return { ...state, phase: "done", roundTimes, roundStartedAt: null, restStartedAt: null };
      }
      return { ...state, phase: "resting", round: state.round + 1, roundTimes, roundStartedAt: null, restStartedAt: event.at, restSec: event.restSec };
    }
    case "skipRest": {
      if (state.phase !== "resting") return state;
      return { ...state, phase: "running", roundStartedAt: event.at, restStartedAt: null };
    }
    case "addRest": {
      if (state.phase !== "resting") return state;
      return { ...state, restSec: state.restSec + event.sec };
    }
    case "cancelRound": {
      if (state.phase !== "running") return state;
      return { ...state, phase: "idle", roundStartedAt: null };
    }
    case "setRounds": {
      const total = Math.max(1, event.total);
      const doneRounds = state.roundTimes.length;
      if (doneRounds >= total) return { ...state, totalRounds: total, phase: state.phase === "running" ? "running" : "done" };
      return { ...state, totalRounds: total, round: Math.min(total, Math.max(state.round, doneRounds + 1)), phase: state.phase === "done" ? "idle" : state.phase };
    }
  }
}

/** زمن الجولة الجارية بالثواني. */
export function runningSeconds(state: CircuitState, nowMs: number): number {
  if (state.phase !== "running" || state.roundStartedAt === null) return 0;
  return Math.max(0, Math.floor((nowMs - state.roundStartedAt) / 1000));
}

/** الفرق عن نفس الجولة آخر مرة: سالب = أسرع. null إذا لا مقارنة. */
export function roundDelta(currentSec: number, lastTimes: readonly number[] | null | undefined, roundIndex: number): number | null {
  const last = lastTimes?.[roundIndex];
  if (last === undefined || last <= 0) return null;
  return currentSec - last;
}
