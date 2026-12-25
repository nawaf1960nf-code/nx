"use client";

import { Check, Flag, Play, Plus, SkipForward, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Button, NumberStepper, Tag, cn, useToast } from "@/components/ui";
import { getRepo, newId } from "@/lib/db";
import { useLastPerformances } from "@/lib/db/hooks";
import { Num, useT } from "@/lib/i18n/react";
import { fromGrams, toGrams } from "@/lib/units";
import { circuitReduce, initialCircuit, roundDelta, runningSeconds, type CircuitEvent, type CircuitState } from "@/lib/workout/circuit";
import { entryFields, stepFor } from "@/lib/workout/entry";
import { useNow } from "@/lib/workout/hooks";
import { circuitExerciseId, circuitRoundsDone, type PlanStep } from "@/lib/workout/plan";
import { playCue, unlockAudio, vibrate } from "@/lib/workout/sound";
import { formatClock, remainingSec } from "@/lib/workout/timer";
import { Clock, restText, targetText, useText, maxWeightField } from "./shared";
import type { Workout } from "./use-workout";

/**
 * الدائرة: المحطات بالتتابع بلا راحة، ويُسجَّل زمن الجولة الكامل. الراحة بين الجولات فقط.
 * كل جولة تُحفظ لحظة إنهائها: زمنها على معرّف الدائرة، ومجموعة لكل محطة بوزنها.
 */
export function CircuitView({ w, step }: { w: Workout; step: PlanStep }) {
  const { t } = useT();
  const text = useText();
  const toast = useToast();
  const session = w.session!;
  const blockExercise = circuitExerciseId(step.blockId);
  const roundSets = useMemo(() => w.sets.filter((s) => s.exerciseId === blockExercise), [w.sets, blockExercise]);
  const doneRounds = circuitRoundsDone(w.sets, step.blockId);
  const times = roundSets.map((s) => s.durationSec ?? 0);
  const stored = w.ui.circuits[step.id];
  const state: CircuitState = useMemo(() => {
    const base = stored ?? initialCircuit(step.rounds, doneRounds, times);
    // القاعدة هي المرجع: جولة حُذفت أو سُجلت من جهاز آخر تعيد ضبط العدّاد.
    if (base.phase === "idle" || base.phase === "done") return { ...initialCircuit(base.totalRounds, doneRounds, times), totalRounds: base.totalRounds, phase: doneRounds >= base.totalRounds ? "done" : "idle" };
    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- times مشتقة من roundSets
  }, [stored, step.rounds, doneRounds, roundSets]);

  const last = useLastPerformances(w.userId, blockExercise, 1, { excludeSessionId: session.id });
  const lastTimes = last?.[0]?.sets.map((s) => s.durationSec ?? 0) ?? null;
  const now = useNow(state.phase === "running" || state.phase === "resting", 250);
  const { setUi } = w;
  const dispatch = (event: CircuitEvent) => setUi((ui) => ({ ...ui, circuits: { ...ui.circuits, [step.id]: circuitReduce(ui.circuits[step.id] ?? state, event) } }));

  const restLeft = state.phase === "resting" && state.restStartedAt !== null ? remainingSec({ startedAt: state.restStartedAt, durationSec: state.restSec }, now) : 0;
  const alerted = useRef<number | null>(null);
  useEffect(() => {
    if (state.phase !== "resting" || state.restStartedAt === null) return;
    if (restLeft === 0 && alerted.current !== state.restStartedAt) {
      alerted.current = state.restStartedAt;
      playCue("restDone");
      vibrate([200, 100, 200], w.prefs.vibrate);
    }
  }, [restLeft, state.phase, state.restStartedAt, w.prefs.vibrate]);

  const busy = useRef(false);
  const finishRound = async () => {
    if (busy.current || state.phase !== "running" || state.roundStartedAt === null) return;
    busy.current = true;
    const at = Date.now();
    const seconds = Math.max(1, Math.round((at - state.roundStartedAt) / 1000));
    const roundIndex = doneRounds;
    const performedAt = new Date(at).toISOString();
    try {
      const repo = getRepo();
      // الزمن الكلي أولًا: هو رقم الدائرة.
      await repo.logSet({ id: newId(), sessionId: session.id, exerciseId: blockExercise, itemId: null, blockId: step.blockId, setIndex: roundIndex, loadType: "time", durationSec: seconds, performedAt });
      for (const item of step.items) {
        const facts = w.facts(item.exerciseId);
        const fields = entryFields(item.target, facts, false);
        const weightG = w.plan?.stationWeights[item.id];
        await repo.logSet({
          id: newId(),
          sessionId: session.id,
          exerciseId: item.exerciseId,
          itemId: item.id,
          blockId: step.blockId,
          setIndex: roundIndex,
          loadType: facts?.loadType ?? "bodyweight",
          weightG: fields.weight && weightG ? weightG : null,
          enteredValue: fields.weight && weightG ? fromGrams(weightG, w.unit) : null,
          enteredUnit: fields.weight && weightG ? w.unit : null,
          reps: item.target.kind === "reps" ? item.target.min : null,
          durationSec: item.target.kind === "time" ? item.target.seconds : null,
          distanceM: item.target.kind === "distance" ? item.target.meters : null,
          performedAt,
        });
      }
      const rest = step.restBetweenRoundsSec ?? 120;
      dispatch({ type: "finishRound", at, restSec: rest });
      playCue("rest");
      const delta = roundDelta(seconds, lastTimes, roundIndex);
      if (delta !== null && delta < 0) toast.show({ tone: "success", message: t("workout.circuit.faster", { time: formatClock(Math.abs(delta)) }) });
    } catch {
      toast.show({ tone: "danger", message: t("workout.log.error") });
    } finally {
      busy.current = false;
    }
  };

  const setStationWeight = (itemId: string, value: number) =>
    w.setPlan((plan) => ({ ...plan, stationWeights: { ...plan.stationWeights, [itemId]: Math.round(toGrams(value, w.unit)) } }));

  const unitLabel = t(w.unit === "kg" ? "unit.kg" : "unit.lb");
  const restRange = step.restBetweenRoundsRangeSec;
  const running = state.phase === "running";

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10" data-testid="circuit" data-phase={state.phase} data-round={state.round}>
      <div className="flex flex-col gap-4">
        <div>
          <Tag tone="accent">{t("workout.kind.circuit")}</Tag>
          <h1 className="mt-1 pb-[0.1em] text-3xl font-black lg:text-4xl" data-testid="exercise-name">
            {text(step.sectionName) || t("workout.kind.circuit")}
          </h1>
          <p className="mt-1 text-muted">
            {t("workout.circuit.summary", { stations: step.items.length, rounds: state.totalRounds, rest: restText(t, step.restBetweenRoundsSec ?? 120, restRange) })}
          </p>
          {step.note && (
            <p className="mt-1 text-sm text-muted" dir="auto">
              {text(step.note)}
            </p>
          )}
          {step.roundsAlternative !== undefined && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">{t("workout.circuit.rounds")}</span>
              {[step.rounds, step.roundsAlternative].sort((a, b) => a - b).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={state.totalRounds === n}
                  onClick={() => dispatch({ type: "setRounds", total: n })}
                  className={cn("min-h-touch min-w-touch rounded-lg border font-display font-bold", state.totalRounds === n ? "border-fg bg-fg text-bg" : "border-border-strong bg-surface")}
                >
                  <Num value={n} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={cn("rounded-2xl border p-4", running ? "border-accent bg-accent-soft" : state.phase === "resting" ? "border-border-strong bg-raised" : "border-border bg-surface")} role="timer" aria-label={t("workout.circuit.timer")}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-display text-lg font-bold" data-testid="circuit-round">
              {state.phase === "done" ? t("workout.circuit.done") : t("workout.roundOf", { n: state.round, total: state.totalRounds })}
            </p>
            <p className="text-sm font-bold text-muted">{running ? t("workout.circuit.running") : state.phase === "resting" ? (restLeft > 0 ? t("workout.rest.title") : t("workout.rest.over")) : ""}</p>
          </div>
          <p className="mt-1 text-center leading-none">
            {running ? <Clock seconds={runningSeconds(state, now)} className="text-6xl" /> : state.phase === "resting" ? <Clock seconds={restLeft} className="text-6xl" /> : <Clock seconds={times.reduce((a, b) => a + b, 0)} className="text-5xl text-muted" />}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {state.phase === "idle" && (
              <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />} onClick={() => { unlockAudio(); playCue("work"); dispatch({ type: "start", at: Date.now() }); }} data-testid="circuit-start">
                {doneRounds === 0 ? t("workout.circuit.start") : t("workout.circuit.startRound", { n: state.round })}
              </Button>
            )}
            {running && (
              <>
                <Button size="xl" fullWidth iconStart={<Flag />} onClick={() => void finishRound()} data-testid="circuit-finish-round">
                  {t("workout.circuit.finishRound")}
                </Button>
                <Button variant="ghost" size="md" iconStart={<Undo2 />} onClick={() => dispatch({ type: "cancelRound" })} data-testid="circuit-cancel">
                  {t("workout.circuit.cancelRound")}
                </Button>
              </>
            )}
            {state.phase === "resting" && (
              <div className="flex gap-2">
                <Button variant="secondary" size="lg" iconStart={<Plus />} onClick={() => dispatch({ type: "addRest", sec: 30 })} data-testid="circuit-add-rest">
                  {t("workout.rest.add30")}
                </Button>
                <Button size="lg" fullWidth iconStart={restLeft > 0 ? <SkipForward /> : <Play fill="currentColor" />} onClick={() => { unlockAudio(); playCue("work"); dispatch({ type: "skipRest", at: Date.now() }); }} data-testid="circuit-next-round">
                  {t("workout.circuit.startRound", { n: state.round })}
                </Button>
              </div>
            )}
            {state.phase === "done" && (
              <p className="flex items-center justify-center gap-2 font-bold text-success" data-testid="circuit-complete">
                <Check className="size-5" strokeWidth={3} aria-hidden="true" />
                {t("workout.circuit.allDone")}
              </p>
            )}
          </div>
        </div>

        <ol className="flex flex-col gap-2" aria-label={t("workout.circuit.stations")} data-testid="stations">
          {step.items.map((item, i) => {
            const facts = w.facts(item.exerciseId);
            const fields = entryFields(item.target, facts, false);
            const weightG = w.plan?.stationWeights[item.id] ?? 0;
            return (
              <li key={item.id} className="rounded-xl border border-border bg-surface p-3">
                <div className="flex items-baseline gap-3">
                  <Num value={i + 1} className="font-display text-lg font-bold text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{text(item.name)}</span>
                    {item.cue && (
                      <span className="block text-sm text-muted" dir="auto">
                        {text(item.cue)}
                      </span>
                    )}
                  </span>
                  <bdi className="shrink-0 font-display font-bold">{targetText(t, item.target)}</bdi>
                </div>
                {fields.weight && fields.loadLabel && !running && (
                  <NumberStepper className="mt-2" label={t(fields.loadLabel)} value={Math.round(fromGrams(weightG, w.unit) * 4) / 4} onChange={(v) => setStationWeight(item.id, v)} step={stepFor(facts?.loadType ?? "dumbbell_each", w.unit)} min={0} max={maxWeightField(w.unit)} unit={unitLabel} size="lg" />
                )}
                {fields.weight && running && weightG > 0 && (
                  <p className="mt-1 text-sm text-muted">
                    <Num value={Math.round(fromGrams(weightG, w.unit) * 4) / 4} /> {unitLabel}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <aside className="mt-6 flex flex-col gap-4 lg:mt-0">
        <section aria-labelledby="circuit-times" data-testid="circuit-times">
          <h2 id="circuit-times" className="text-lg font-bold">
            {t("workout.circuit.times")}
          </h2>
          {times.length === 0 && !lastTimes?.length ? (
            <p className="mt-1 text-muted">{t("workout.circuit.noTimes")}</p>
          ) : (
            <table className="mt-2 w-full text-start">
              <thead>
                <tr className="text-sm text-muted">
                  <th scope="col" className="py-1 text-start font-medium">{t("workout.circuit.roundCol")}</th>
                  <th scope="col" className="py-1 text-start font-medium">{t("workout.circuit.todayCol")}</th>
                  <th scope="col" className="py-1 text-start font-medium">{t("workout.circuit.lastCol")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: Math.max(state.totalRounds, times.length, lastTimes?.length ?? 0) }, (_, i) => {
                  const delta = times[i] !== undefined ? roundDelta(times[i], lastTimes, i) : null;
                  return (
                    <tr key={i}>
                      <th scope="row" className="py-2 text-start font-medium"><Num value={i + 1} /></th>
                      <td className="py-2 font-display text-lg font-bold" data-testid={`round-time-${i}`}>
                        {times[i] !== undefined ? <Clock seconds={times[i]} /> : <span className="text-subtle">–</span>}
                        {delta !== null && delta !== 0 && (
                          <span className={cn("ms-2 font-sans text-sm font-medium", delta < 0 ? "text-success" : "text-muted")}>
                            <bdi dir="ltr">{delta < 0 ? "−" : "+"}{formatClock(Math.abs(delta))}</bdi>
                          </span>
                        )}
                      </td>
                      <td className="py-2 font-display text-muted">{lastTimes?.[i] ? <Clock seconds={lastTimes[i]} className="font-bold" /> : <span className="text-subtle">–</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {step.focusTime && <p className="mt-2 text-sm text-muted">{t("workout.circuit.focusTime")}</p>}
        </section>
      </aside>
    </div>
  );
}
