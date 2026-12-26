"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleAlert, Dumbbell, Flag, ListOrdered, Menu, Play, StretchHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Button, ButtonLink, Dialog, EmptyState, IconButton, Skeleton, SkeletonGroup, cn, useToast } from "@/components/ui";
import { NAV_BACK, NAV_FORWARD, PageTransition, Stagger } from "@/components/ui/motion";
import { getRepo } from "@/lib/db";
import type { SetLog } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { useNow, useWakeLock } from "@/lib/workout/hooks";
import { isStepComplete, supersetPairComplete, type PlanItem, type PlanStep } from "@/lib/workout/plan";
import { playCue, unlockAudio, vibrate } from "@/lib/workout/sound";
import { clearUi, deleteSessionClips } from "@/lib/workout/store";
import { extendRest, isRestOver } from "@/lib/workout/timer";
import { logSetNow } from "./actions";
import { CircuitView } from "./circuit-view";
import { EditSetSheet } from "./edit-set-sheet";
import type { PanelCallbacks } from "./exercise-panel";
import { IntervalView } from "./interval-view";
import { RestTimer } from "./rest-timer";
import { GeneralWarmupList, MenuSheet, PlateSheet, SafetySheet, StepsSheet, SwapSheet, WarmupSetsSheet } from "./sheets";
import { useText } from "./shared";
import { StraightView, SupersetView } from "./step-views";
import { useWorkout, type Workout } from "./use-workout";
import { VideoSheet } from "./video";
import { VoiceSheet, type VoiceResult } from "./voice";

type SheetState =
  | { kind: "swap"; item: PlanItem }
  | { kind: "plates"; weightG: number }
  | { kind: "warmup"; item: PlanItem; weightG: number }
  | { kind: "voice"; apply: (v: VoiceResult) => void }
  | { kind: "video"; item: PlanItem }
  | { kind: "edit"; set: SetLog }
  | { kind: "safety" }
  | { kind: "menu" }
  | { kind: "steps" }
  | null;

function MobilityList({ w }: { w: Workout }) {
  const text = useText();
  const items = w.plan?.day.mobility ?? [];
  if (items.length === 0) return null;
  return (
    <ol className="divide-y divide-border" data-testid="mobility">
      {items.map((m) => (
        <li key={m.name.ar} className="flex items-baseline justify-between gap-3 py-2.5">
          <span dir="auto">{text(m.name)}</span>
          <span className="shrink-0 text-end font-medium text-muted" dir="auto">
            {text(m.dose)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** قبل أول تمرين: إحماء عام لعضلات اليوم وتمارين الحركة المكتوبة في البرنامج. */
function PrepView({ w, onBegin }: { w: Workout; onBegin: () => void }) {
  const { t } = useT();
  const text = useText();
  const day = w.plan!.day;
  return (
    <Stagger className="mx-auto flex max-w-2xl flex-col gap-5" data-testid="prep">
      <div>
        <p className="text-sm font-medium text-muted">{t("workout.prep.kicker")}</p>
        <h1 className="pb-[0.1em] text-3xl font-black">{text(day.shortName ?? day.name)}</h1>
        {day.intro && (
          <p className="mt-1 text-muted" dir="auto">
            {text(day.intro)}
          </p>
        )}
      </div>
      <section aria-labelledby="prep-general">
        <h2 id="prep-general" className="text-lg font-bold">
          {t("workout.prep.general")}
        </h2>
        <GeneralWarmupList steps={w.steps} />
      </section>
      {(day.mobility?.length ?? 0) > 0 && (
        <section aria-labelledby="prep-mobility">
          <h2 id="prep-mobility" className="text-lg font-bold">
            {t("workout.prep.mobility")}
          </h2>
          <p className="text-sm text-muted">{t("workout.prep.mobility.body")}</p>
          <MobilityList w={w} />
        </section>
      )}
      <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />} onClick={onBegin} data-testid="prep-begin">
        {t("workout.prep.begin")}
      </Button>
    </Stagger>
  );
}

function CooldownView({ w, onFinish, onBack }: { w: Workout; onFinish: () => void; onBack: () => void }) {
  const { t } = useT();
  const hasMobility = (w.plan?.day.mobility?.length ?? 0) > 0;
  return (
    <Stagger className="mx-auto flex max-w-2xl flex-col gap-5" data-testid="cooldown">
      <div>
        <p className="text-sm font-medium text-muted">{t("workout.cooldown.kicker")}</p>
        <h1 className="pb-[0.1em] text-3xl font-black">{t("workout.cooldown.title")}</h1>
        <p className="mt-1 text-muted">{hasMobility ? t("workout.cooldown.body") : t("workout.cooldown.bodyNoList")}</p>
      </div>
      {hasMobility && (
        <section aria-label={t("workout.prep.mobility")}>
          <MobilityList w={w} />
        </section>
      )}
      <Button size="xl" fullWidth iconStart={<Flag />} onClick={onFinish} data-testid="finish-workout">
        {t("workout.finish")}
      </Button>
      <Button variant="ghost" size="md" onClick={onBack} className="self-center" data-testid="cooldown-back">
        {t("workout.cooldown.back")}
      </Button>
    </Stagger>
  );
}

/** شاشة التمرين: بلا شريط تنقل. كل شيء يُقرأ من القاعدة وحالة الجلسة المحفوظة، فإغلاق الصفحة يرجع لنفس المكان. */
export function WorkoutScreen() {
  const w = useWorkout();
  const { t, dir } = useT();
  const text = useText();
  const router = useRouter();
  const toast = useToast();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [confirm, setConfirm] = useState<"finish" | "discard" | null>(null);
  const [busy, setBusy] = useState(false);
  const { ui, setUi, steps, sets, session } = w;
  const stepIndex = Math.min(ui.stepIndex, Math.max(0, steps.length - 1));
  const step: PlanStep | undefined = steps[stepIndex];
  // اتجاه دخول التمرين عند التنقل بين الخطوات: التالي يدخل من نهاية السطر والسابق من بدايته.
  const [seenStep, setSeenStep] = useState({ index: stepIndex, dir: 0 });
  if (seenStep.index !== stepIndex) setSeenStep({ index: stepIndex, dir: stepIndex > seenStep.index ? 1 : -1 });

  useWakeLock(w.status === "ready");

  // مؤقت الراحة: التنبيه مرة واحدة عند الانتهاء، حتى لو أُعيد تحميل الصفحة بعدها.
  const rest = ui.rest;
  const now = useNow(rest !== null && !rest.alerted, 250);
  useEffect(() => {
    if (!rest || rest.alerted) return;
    if (isRestOver(rest, now)) {
      // انتهت والصفحة مغلقة منذ مدة: لا صوت متأخر.
      if (now - (rest.startedAt + rest.durationSec * 1000) < 5000) {
        playCue("restDone");
        vibrate([200, 100, 200], w.prefs.vibrate);
      }
      setUi((u) => (u.rest ? { ...u, rest: { ...u.rest, alerted: true } } : u));
    }
  }, [rest, now, setUi, w.prefs.vibrate]);

  const goTo = useCallback((index: number) => setUi((u) => ({ ...u, phase: "work", stepIndex: Math.max(0, Math.min(steps.length - 1, index)), stopwatch: null })), [setUi, steps.length]);

  const onLogged = useCallback(
    (loggedStep: PlanStep, item: PlanItem, set: SetLog) => {
      const withNew = sets.some((s) => s.id === set.id) ? sets : [...sets, set];
      let restSec = 0;
      if (loggedStep.kind === "superset") restSec = supersetPairComplete(loggedStep, withNew) ? loggedStep.restSec : 0;
      else restSec = item.restSec || loggedStep.restSec;
      setUi((u) => ({ ...u, rest: restSec > 0 ? { startedAt: Date.now(), durationSec: restSec, stepId: loggedStep.id } : null }));
    },
    [sets, setUi],
  );

  const callbacks: PanelCallbacks = useMemo(
    () => ({
      onLogged,
      onSwap: (item) => setSheet({ kind: "swap", item }),
      onPlates: (weightG) => setSheet({ kind: "plates", weightG }),
      onWarmup: (item, weightG) => setSheet({ kind: "warmup", item, weightG }),
      onVoice: (apply) => setSheet({ kind: "voice", apply }),
      onVideo: (item) => setSheet({ kind: "video", item }),
      onEdit: (set) => setSheet({ kind: "edit", set }),
    }),
    [onLogged],
  );

  const finish = async (requested: "done" | "abandoned") => {
    if (!session || busy) return;
    // تمرين بلا أي مجموعة لا يُحسب يومًا منجزًا.
    const status = sets.length === 0 ? "abandoned" : requested;
    setBusy(true);
    try {
      await getRepo().finishSession(session.id, { status });
      await deleteSessionClips(session.id).catch(() => {});
      await clearUi(session.id).catch(() => {});
      if (status === "done") {
        playCue("finish");
        router.replace(`/workout/summary?id=${session.id}`, { transitionTypes: NAV_FORWARD });
      } else router.replace("/", { transitionTypes: NAV_BACK });
    } catch {
      toast.show({ tone: "danger", message: t("workout.finish.error") });
      setBusy(false);
    }
  };

  if (w.status === "loading" || (busy && w.status === "none")) {
    return (
      <SkeletonGroup className="mx-auto flex max-w-2xl flex-col gap-4 p-4 pt-safe">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </SkeletonGroup>
    );
  }
  if (w.status === "none") {
    return (
      <main id="main" className="mx-auto max-w-2xl p-4 pt-safe" data-testid="workout-none">
        <EmptyState icon={<Dumbbell />} title={t("workout.none.title")} body={t("workout.none.body")} action={<ButtonLink href="/">{t("workout.none.action")}</ButtonLink>} headingLevel={2} />
      </main>
    );
  }
  if (w.status === "broken" || !session || !w.plan) {
    return (
      <main id="main" className="mx-auto flex max-w-2xl flex-col gap-4 p-4 pt-safe" data-testid="workout-broken">
        <EmptyState
          icon={<CircleAlert />}
          title={t("workout.broken.title")}
          body={t("workout.broken.body", { n: sets.length })}
          action={
            <Button onClick={() => void finish("done")} loading={busy}>
              {t("workout.finish")}
            </Button>
          }
        />
      </main>
    );
  }

  const completeCount = steps.filter((s) => isStepComplete(s, sets)).length;
  const remaining = steps.length - completeCount;
  const stepComplete = step ? isStepComplete(step, sets) : false;
  const isLast = stepIndex >= steps.length - 1;
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const currentItem = step && step.kind !== "circuit" ? step.items[0] : null;
  const nextStep = steps[stepIndex + 1];
  const restHint = rest && step && stepComplete && nextStep ? t("workout.rest.next", { name: nextStep.kind === "circuit" ? t("workout.kind.circuit") : text(nextStep.items[0].name) }) : undefined;

  return (
    <PageTransition>
    <div className="flex min-h-dvh flex-col" onPointerDownCapture={unlockAudio} data-testid="workout" data-phase={ui.phase} data-step={stepIndex}>
      <header className="@container sticky top-0 z-20 border-b border-hairline bg-bg/90 pt-safe shadow-e1 backdrop-blur-md">
        {/* شاشة ضيقة مع خط مكبّر: نلغي الفراغات حتى تبقى الأزرار الثلاثة داخل العرض. */}
        <div className="mx-auto flex max-w-6xl items-center gap-1 px-2 py-1.5 @max-[20rem]:gap-0 @max-[20rem]:px-0">
          <IconButton label={t("workout.leave")} icon={<X />} onClick={() => router.push("/", { transitionTypes: NAV_BACK })} data-testid="workout-leave" />
          <div className="min-w-0 flex-1 px-1 @max-[20rem]:px-0">
            <p className="truncate font-display font-bold leading-tight">{session.title}</p>
            <p className="text-xs text-muted" data-testid="progress-text">
              {ui.phase === "prep" ? t("workout.phase.prep") : ui.phase === "cooldown" ? t("workout.phase.cooldown") : t("workout.progress", { n: stepIndex + 1, total: steps.length })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSheet({ kind: "safety" })}
            data-testid="safety-open"
            className="flex min-h-touch shrink-0 items-center gap-1.5 rounded-full bg-danger-soft px-3 text-sm font-bold text-danger press hover:brightness-110"
          >
            <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
            {/* شاشة ضيقة أو خط مكبّر: تبقى الأيقونة والاسم لقارئ الشاشة. */}
            <span className="whitespace-nowrap @max-[22rem]:sr-only">{t("workout.safety.open")}</span>
          </button>
          <IconButton label={t("workout.menu.title")} icon={<Menu />} onClick={() => setSheet({ kind: "menu" })} data-testid="menu-open" />
        </div>
        {/* تقدم التمرين: شرطة لكل تمرين (مكتمل ممتلئ، الحالي زعفراني). تمارين كثيرة جدًا ترجع لشريط واحد. */}
        <div className="mx-auto flex h-1.5 max-w-6xl gap-0.5 px-2" role="progressbar" aria-label={t("workout.progress.label")} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={completeCount}>
          {steps.length <= 24 ? (
            steps.map((s, i) => {
              const done = isStepComplete(s, sets);
              return (
                <span key={s.id} className="relative flex-1 overflow-hidden rounded-full bg-border">
                  <span
                    className={cn("absolute inset-0 rounded-full transition-transform duration-(--dur-slow) ease-spring rtl:origin-right ltr:origin-left", done ? "scale-x-100 bg-success" : i === stepIndex && ui.phase === "work" ? "scale-x-100 bg-accent-graphic" : "scale-x-0 bg-success")}
                  />
                </span>
              );
            })
          ) : (
            <span className="relative flex-1 overflow-hidden rounded-full bg-border">
              <span className="absolute inset-0 rounded-full bg-accent-graphic transition-transform duration-(--dur-slow) rtl:origin-right ltr:origin-left" style={{ transform: `scaleX(${steps.length ? completeCount / steps.length : 0})` }} />
            </span>
          )}
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-6 pt-4 lg:px-8 lg:pt-8">
        {rest && ui.phase !== "prep" && (
          <div className="sticky top-[calc(env(safe-area-inset-top)+4rem)] z-10 mb-4">
            <RestTimer
              rest={rest}
              nextHint={restHint}
              onSkip={() => setUi((u) => ({ ...u, rest: null }))}
              onAdd={() => setUi((u) => (u.rest ? { ...u, rest: { ...extendRest(u.rest, 30, Date.now()), stepId: u.rest.stepId } } : u))}
            />
          </div>
        )}

        {ui.phase === "prep" && <PrepView w={w} onBegin={() => setUi((u) => ({ ...u, phase: "work" }))} />}
        {ui.phase === "cooldown" && <CooldownView w={w} onFinish={() => (sets.length === 0 ? setConfirm("discard") : remaining > 0 ? setConfirm("finish") : void finish("done"))} onBack={() => setUi((u) => ({ ...u, phase: "work" }))} />}
        {ui.phase === "work" && step && (
          <>
            {step.sectionName && step.kind !== "circuit" && (
              <p className="mb-1 text-sm font-medium text-muted" data-testid="section-name">
                {text(step.sectionName)}
              </p>
            )}
            <div key={step.id} style={seenStep.dir !== 0 ? ({ animation: "vt-in var(--dur-slow) var(--ease-standard) backwards", "--vt-from": seenStep.dir > 0 ? "2rem" : "-2rem" } as CSSProperties) : undefined} data-testid="step-view">
              {step.kind === "straight" && <StraightView key={step.id} w={w} step={step} callbacks={callbacks} />}
              {step.kind === "superset" && <SupersetView key={step.id} w={w} step={step} callbacks={callbacks} />}
              {step.kind === "circuit" && <CircuitView key={step.id} w={w} step={step} />}
              {step.kind === "interval" && <IntervalView key={step.id} w={w} step={step} />}
            </div>

            <nav aria-label={t("workout.nav.label")} className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <IconButton label={t("workout.nav.prev")} icon={<Prev />} variant="secondary" size="lg" disabled={stepIndex === 0} onClick={() => goTo(stepIndex - 1)} data-testid="step-prev" />
              <Button variant="secondary" size="lg" iconStart={<ListOrdered />} onClick={() => setSheet({ kind: "steps" })} data-testid="steps-open" aria-label={t("workout.steps.title")} className="shrink-0">
                <bdi dir="ltr" data-num="" className="whitespace-nowrap">
                  {stepIndex + 1}/{steps.length}
                </bdi>
              </Button>
              <Button
                variant={stepComplete ? "primary" : "secondary"}
                size="lg"
                className="flex-1 basis-32"
                iconEnd={isLast ? <StretchHorizontal /> : <Next />}
                onClick={() => (isLast ? setUi((u) => ({ ...u, phase: "cooldown" })) : goTo(stepIndex + 1))}
                data-testid="step-next"
              >
                {isLast ? t("workout.nav.cooldown") : stepComplete ? t("workout.nav.next") : t("workout.nav.skip")}
              </Button>
            </nav>
          </>
        )}
      </main>

      <SwapSheet w={w} item={sheet?.kind === "swap" ? sheet.item : null} onClose={() => setSheet(null)} />
      <PlateSheet open={sheet?.kind === "plates"} onClose={() => setSheet(null)} unit={w.unit} initialG={sheet?.kind === "plates" ? sheet.weightG : 0} barWeightG={w.settings?.barWeightG ?? 20000} userId={w.userId} />
      <WarmupSetsSheet
        w={w}
        item={sheet?.kind === "warmup" ? sheet.item : null}
        workWeightG={sheet?.kind === "warmup" ? sheet.weightG : 0}
        onClose={() => setSheet(null)}
        onLog={async (item, weightG, reps) => {
          const facts = w.facts(item.exerciseId);
          const value = w.unit === "kg" ? weightG / 1000 : Math.round((weightG / 453.59237) * 2) / 2;
          await logSetNow({
            sessionId: session.id,
            gymId: session.gymId,
            userId: w.userId,
            unit: w.unit,
            item,
            loadType: facts?.loadType ?? "machine",
            fields: { weight: true, reps: true, rir: false, duration: false, distance: false },
            values: { weight: value, reps, rir: null, durationSec: 0, distanceM: 0 },
            setIndex: sets.filter((s) => s.itemId === item.id).length,
            kind: "warmup",
          });
        }}
      />
      <VoiceSheet open={sheet?.kind === "voice"} onClose={() => setSheet(null)} unit={w.unit} onConfirm={(v) => sheet?.kind === "voice" && sheet.apply(v)} />
      {sheet?.kind === "video" && <VideoSheet open onClose={() => setSheet(null)} sessionId={session.id} itemId={sheet.item.id} />}
      <EditSetSheet set={sheet?.kind === "edit" ? sheet.set : null} unit={w.unit} onClose={() => setSheet(null)} />
      <SafetySheet
        open={sheet?.kind === "safety"}
        onClose={() => setSheet(null)}
        onStop={() => {
          setSheet(null);
          void finish("done");
        }}
      />
      <MenuSheet
        open={sheet?.kind === "menu"}
        onClose={() => setSheet(null)}
        w={w}
        item={currentItem}
        onFinish={() => {
          setSheet(null);
          if (sets.length === 0) setConfirm("discard");
          else if (remaining > 0) setConfirm("finish");
          else void finish("done");
        }}
        onDiscard={() => {
          setSheet(null);
          setConfirm("discard");
        }}
      />
      <StepsSheet
        open={sheet?.kind === "steps"}
        onClose={() => setSheet(null)}
        steps={steps}
        sets={sets}
        current={stepIndex}
        onPick={(index) => {
          setSheet(null);
          goTo(index);
        }}
      />

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "discard" ? t("workout.discard.title") : t("workout.finish.title")}
        description={confirm === "discard" ? t("workout.discard.body", { n: sets.length }) : t("workout.finish.body", { n: remaining })}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setConfirm(null)}>
              {t("workout.finish.continue")}
            </Button>
            <Button
              variant={confirm === "discard" ? "danger" : "primary"}
              size="lg"
              loading={busy}
              onClick={() => {
                const status = confirm === "discard" ? "abandoned" : "done";
                setConfirm(null);
                void finish(status);
              }}
              data-testid="confirm-finish"
            >
              {confirm === "discard" ? t("workout.discard.confirm") : t("workout.finish.confirm")}
            </Button>
          </>
        }
      />
      <span className={cn("sr-only")} aria-live="polite">
        {rest?.alerted ? t("workout.rest.over") : ""}
      </span>
    </div>
    </PageTransition>
  );
}
