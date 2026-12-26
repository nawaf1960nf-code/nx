"use client";

import { Check, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, Tag, cn, useToast } from "@/components/ui";
import { getRepo, newId } from "@/lib/db";
import { useLastPerformances } from "@/lib/db/hooks";
import { Num, useT } from "@/lib/i18n/react";
import { useNow } from "@/lib/workout/hooks";
import { doneCount, type PlanStep } from "@/lib/workout/plan";
import { playCue, unlockAudio, vibrate } from "@/lib/workout/sound";
import { intervalAt, intervalTotalSec, type IntervalSpec } from "@/lib/workout/timer";
import { Clock, useText } from "./shared";
import { withSetLock } from "./actions";
import type { Workout } from "./use-workout";

const LEAD_SEC = 5;

/**
 * مؤقت الفترات: عمل/راحة × جولات. يعدّ الجولات ويصفّر عند كل تبديل، وكل جولة عمل
 * تُسجَّل لحظة انتهائها. الحالة كلها من طابع البداية المحفوظ (تكمل بعد إعادة التحميل).
 *
 * الجولة الجارية تُسجَّل تلقائيًا حتى لو انتهت والصفحة مخفية. أما إذا مرّ وقت أكثر من جولة والتطبيق
 * مغلق أو مخفي فلا نعرف هل كمّل المستخدم أم وقف: نسأله «كم جولة كملت؟» ونسجّل ما يؤكده فقط.
 */
export function IntervalView({ w, step }: { w: Workout; step: PlanStep }) {
  const { t, tn } = useT();
  const text = useText();
  const toast = useToast();
  const session = w.session!;
  const item = step.items[0];
  const done = doneCount(w.sets, item.id);
  const spec: IntervalSpec = useMemo(() => ({ workSec: step.workSec ?? 30, restSec: step.restSec, rounds: step.rounds, leadSec: LEAD_SEC }), [step.workSec, step.restSec, step.rounds]);
  const run = w.ui.intervals[step.id];
  const now = useNow(run !== undefined, 200);
  const snap = run ? intervalAt(spec, run, now) : null;
  const { setUi } = w;
  const last = useLastPerformances(w.userId, item.exerciseId, 1, { excludeSessionId: session.id });

  // صفارة عند كل تبديل. بعد إعادة التحميل لا نعيد صفارات فاتت.
  const switches = useRef<number | null>(null);
  useEffect(() => {
    if (!snap) {
      switches.current = null;
      return;
    }
    if (switches.current === null) {
      switches.current = snap.switches;
      return;
    }
    if (snap.switches !== switches.current) {
      switches.current = snap.switches;
      playCue(snap.phase === "work" ? "work" : snap.phase === "done" ? "finish" : "rest");
      vibrate(snap.phase === "work" ? [150, 80, 150] : 300, w.prefs.vibrate);
    }
  }, [snap, w.prefs.vibrate]);

  const logging = useRef(false);
  const completed = snap?.completedRounds ?? 0;
  const phase = snap?.phase;
  // أكثر من جولة مرّت بلا تسجيل = قفزة وقت (التطبيق كان مغلقًا أو مخفيًا): ننتظر تأكيد المستخدم.
  const unconfirmed = run !== undefined && completed - done >= 2;
  const [picked, setPicked] = useState<number | null>(null);
  const choice = picked !== null && picked >= done && picked <= completed ? picked : completed;

  const logRounds = async (upTo: number) => {
    if (!run || logging.current) return;
    logging.current = true;
    try {
      await withSetLock(session.id, async () => {
        const repo = getRepo();
        // نقرأ القاعدة قبل الكتابة داخل القفل: لا تتكرر جولة لو سجّلها تبويب آخر.
        const existing = (await repo.getSessionSets(session.id)).filter((s) => s.itemId === item.id && s.kind === "work").length;
        for (let i = existing; i < upTo; i++) {
          const endMs = run.startedAt + (LEAD_SEC + (i - run.roundsBefore) * (spec.workSec + spec.restSec) + spec.workSec) * 1000;
          await repo.logSet({
            id: newId(),
            sessionId: session.id,
            exerciseId: item.exerciseId,
            itemId: item.id,
            blockId: step.blockId,
            setIndex: i,
            loadType: "time",
            durationSec: spec.workSec,
            performedAt: new Date(Math.min(Date.now(), endMs)).toISOString(),
          });
        }
      });
    } catch {
      toast.show({ tone: "danger", message: t("workout.log.error") });
    } finally {
      logging.current = false;
    }
  };

  const confirmRounds = async () => {
    const upTo = choice;
    const behind = upTo < completed;
    await logRounds(upTo);
    setPicked(null);
    // أكّد أقل مما حسبه المؤقت: المؤقت لم يعد يطابق الواقع، نوقفه ويكمل المستخدم من الجولة التالية بزر واحد.
    if (behind) stop();
  };

  // تسجيل الجولة التي انتهت للتو (جولة واحدة فقط؛ أكثر من ذلك يحتاج تأكيدًا).
  const logRoundsRef = useRef(logRounds);
  useEffect(() => {
    logRoundsRef.current = logRounds;
  });
  useEffect(() => {
    if (!run || completed <= done || completed - done >= 2) return;
    void logRoundsRef.current(completed);
  }, [run, completed, done]);

  useEffect(() => {
    if (phase === "done" && run && done >= spec.rounds) {
      setUi((ui) => {
        const intervals = { ...ui.intervals };
        delete intervals[step.id];
        return { ...ui, intervals };
      });
    }
  }, [phase, run, done, spec.rounds, setUi, step.id]);

  const start = () => {
    unlockAudio();
    playCue("tick");
    setUi((ui) => ({ ...ui, rest: null, intervals: { ...ui.intervals, [step.id]: { startedAt: Date.now(), roundsBefore: done } } }));
  };
  const stop = () =>
    setUi((ui) => {
      const intervals = { ...ui.intervals };
      delete intervals[step.id];
      return { ...ui, intervals };
    });

  const allDone = done >= spec.rounds && !run;
  const tone = !snap ? "idle" : snap.phase;
  const totalMin = Math.round(intervalTotalSec(spec) / 60);

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10" data-testid="interval" data-phase={tone} data-done={done}>
      <div className="flex flex-col gap-4">
        <div>
          <Tag tone="accent">{t("workout.kind.interval")}</Tag>
          <h1 className="mt-1 pb-[0.1em] text-3xl font-black lg:text-4xl" data-testid="exercise-name">
            {text(item.name)}
          </h1>
          <p className="mt-1 text-muted" data-testid="interval-spec">
            {t("workout.interval.summary", { work: spec.workSec, rest: spec.restSec, rounds: spec.rounds, minutes: totalMin })}
          </p>
          {item.cue && (
            <p className="mt-2 rounded-xl bg-sunken p-3" dir="auto" data-testid="exercise-cue">
              {text(item.cue)}
            </p>
          )}
          {step.effort?.rpe !== undefined && <p className="mt-1 text-sm text-muted">{t("workout.interval.effort", { rpe: step.effort.rpe })}</p>}
          {step.note && (
            <p className="mt-1 text-sm text-muted" dir="auto">
              {text(step.note)}
            </p>
          )}
        </div>

        <div
          role="timer"
          aria-label={t("workout.interval.timer")}
          className={cn(
            "rounded-2xl border p-5 text-center transition-ui",
            tone === "work" ? "border-accent bg-accent text-on-accent" : tone === "rest" ? "border-border-strong bg-raised" : tone === "lead" ? "border-border-strong bg-sunken" : "border-border bg-surface",
          )}
        >
          <p className="font-display text-xl font-bold" data-testid="interval-phase">
            {allDone ? t("workout.interval.done") : !snap ? t("workout.interval.ready") : snap.phase === "lead" ? t("workout.interval.lead") : snap.phase === "work" ? t("workout.interval.work") : snap.phase === "rest" ? t("workout.interval.rest") : t("workout.interval.done")}
          </p>
          <p className="mt-1 leading-none">
            <Clock seconds={snap && snap.phase !== "done" ? Math.ceil(snap.remainingMs / 1000) : allDone ? 0 : spec.workSec} className="text-6xl" />
          </p>
          <p className="mt-2 font-display text-lg font-bold" data-testid="interval-round">
            {t("workout.roundOf", { n: Math.min(spec.rounds, snap ? snap.round : done + (allDone ? 0 : 1)), total: spec.rounds })}
          </p>
          <ol className="mt-3 flex justify-center gap-2" aria-label={t("workout.interval.rounds")}>
            {Array.from({ length: spec.rounds }, (_, i) => (
              <li key={i} className={cn("flex size-8 items-center justify-center rounded-full border font-display text-sm font-bold", i < done ? "border-success bg-success text-bg" : tone === "work" ? "border-on-accent" : "border-border-strong text-muted")}>
                {i < done ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : <Num value={i + 1} />}
              </li>
            ))}
          </ol>
        </div>

        {!allDone &&
          (run ? (
            <Button variant="secondary" size="xl" fullWidth iconStart={<Pause />} onClick={stop} data-testid="interval-stop">
              {t("workout.interval.stop")}
            </Button>
          ) : (
            <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />} onClick={start} data-testid="interval-start">
              {done > 0 ? t("workout.interval.resume", { n: done + 1 }) : t("workout.interval.start")}
            </Button>
          ))}
        {allDone && (
          <p className="flex items-center justify-center gap-2 rounded-xl bg-success-soft p-4 font-bold text-success" data-testid="interval-complete">
            <Check className="size-5" strokeWidth={3} aria-hidden="true" />
            {t("workout.interval.allDone", { n: done })}
          </p>
        )}
        {run && <p className="text-center text-sm text-muted">{t("workout.interval.keepOpen")}</p>}
      </div>

      <Dialog
        open={unconfirmed}
        onClose={() => undefined}
        title={t("workout.interval.ask.title")}
        description={t("workout.interval.ask.body", { rounds: tn("count.rounds", completed - done) })}
        actions={
          <Button onClick={() => void confirmRounds()} data-testid="interval-ask-confirm">
            {t("workout.interval.ask.confirm")}
          </Button>
        }
      >
        <div role="radiogroup" aria-label={t("workout.interval.ask.title")} className="flex flex-wrap gap-2" data-testid="interval-ask" data-computed={completed} data-done={done}>
          {Array.from({ length: completed - done + 1 }, (_, i) => done + i).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={choice === n}
              onClick={() => setPicked(n)}
              className={cn(
                "flex size-touch-lg items-center justify-center rounded-xl border font-display text-xl font-bold transition-ui active:scale-95",
                choice === n ? "border-accent bg-accent text-on-accent" : "border-border-strong bg-surface hover:border-fg",
              )}
              data-testid={`interval-ask-${n}`}
            >
              <Num value={n} />
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">{t("workout.interval.ask.note", { total: spec.rounds })}</p>
      </Dialog>

      <aside className="mt-6 lg:mt-0">
        <h2 className="text-lg font-bold">{t("workout.last.title")}</h2>
        {last === undefined ? null : last[0] ? (
          <p className="mt-1 text-muted" data-testid="interval-last">
            {t("workout.interval.lastCount", { rounds: tn("count.rounds", last[0].sets.length), sec: last[0].sets[0]?.durationSec ?? spec.workSec })}
          </p>
        ) : (
          <p className="mt-1 text-muted">{t("workout.last.none")}</p>
        )}
      </aside>
    </div>
  );
}
