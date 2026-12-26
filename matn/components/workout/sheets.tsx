"use client";

import { AlertTriangle, ArrowLeftRight, Check, Flame, Phone, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, NumberStepper, SegmentedControl, Sheet, Skeleton, Tag, Toggle, cn } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { Localized, SetLog, Unit } from "@/lib/domain/types";
import { DEFAULT_EMERGENCY_NUMBER, RED_FLAGS, generalWarmup, screenSymptoms, warmupSets, type RedFlag } from "@/lib/engine";
import { loadExerciseLibrary } from "@/lib/exercises";
import type { MessageKey } from "@/lib/i18n";
import { Ltr, Num, useT } from "@/lib/i18n/react";
import { BAR_WEIGHTS_KG, BAR_WEIGHTS_LB, calcPlates, formatWeight, fromGrams, toGrams } from "@/lib/units";
import { STEP_CHOICES, loadSettingsFor, stepFor } from "@/lib/workout/entry";
import type { ExerciseFacts, PlanItem, PlanStep, Swap } from "@/lib/workout/plan";
import { factsOf } from "@/lib/workout/session";
import { useReasonText, useText, maxWeightField } from "./shared";
import type { Workout } from "./use-workout";

/* ---------- تبديل التمرين: «الجهاز مشغول» ---------- */

interface SwapOption {
  exerciseId: string;
  name: Localized;
  cue?: Localized;
  via: Swap["via"];
  facts?: ExerciseFacts;
}

export function SwapSheet({ w, item, onClose }: { w: Workout; item: PlanItem | null; onClose: () => void }) {
  const { t } = useT();
  const text = useText();
  const [loaded, setLoaded] = useState<{ id: string; options: SwapOption[] } | null>(null);
  const originalId = item?.originalExerciseId;
  const library = loaded && loaded.id === originalId ? loaded.options : null;

  useEffect(() => {
    if (!originalId) return;
    let cancelled = false;
    loadExerciseLibrary()
      .then((lib) => {
        if (cancelled) return;
        setLoaded({ id: originalId, options: lib.alternativesFor(originalId, undefined, 8).map((entry) => ({ exerciseId: entry.id, name: entry.name, via: "library" as const, facts: factsOf(entry) })) });
      })
      .catch(() => !cancelled && setLoaded({ id: originalId, options: [] }));
    return () => {
      cancelled = true;
    };
  }, [originalId]);

  if (!item) return null;

  const owner: SwapOption[] = item.alternatives.map((a) => ({ exerciseId: a.exerciseId, name: a.name ?? w.facts(a.exerciseId)?.name ?? { ar: a.exerciseId, en: a.exerciseId }, via: "alternative" as const }));
  const variants: SwapOption[] = item.variants.map((v) => ({ exerciseId: v.exerciseId, name: v.name ?? w.facts(v.exerciseId)?.name ?? { ar: v.exerciseId, en: v.exerciseId }, ...(v.cue ? { cue: v.cue } : {}), via: "variant" as const }));
  const seen = new Set([item.originalExerciseId, ...owner.map((o) => o.exerciseId), ...variants.map((o) => o.exerciseId)]);
  const others = (library ?? []).filter((o) => !seen.has(o.exerciseId));

  const choose = (option: SwapOption | null) => {
    w.setPlan((plan) => {
      const swaps = { ...plan.swaps };
      const facts = { ...plan.facts };
      if (option === null) delete swaps[item.id];
      else {
        swaps[item.id] = { exerciseId: option.exerciseId, name: option.name, ...(option.cue ? { cue: option.cue } : {}), via: option.via };
        if (option.facts && !facts[option.exerciseId]) facts[option.exerciseId] = option.facts;
      }
      return { ...plan, swaps, facts };
    });
    // قيم الخانات تخص التمرين السابق.
    w.setUi((ui) => {
      const fields = { ...ui.fields };
      delete fields[item.id];
      return { ...ui, fields };
    });
    onClose();
  };

  const row = (option: SwapOption, tag?: string) => {
    const current = item.exerciseId === option.exerciseId;
    return (
      <li key={`${option.via}-${option.exerciseId}`}>
        <button
          type="button"
          onClick={() => choose(option)}
          aria-pressed={current}
          data-testid={`swap-${option.exerciseId}`}
          data-via={option.via}
          className={cn("flex min-h-touch-lg w-full items-center gap-3 rounded-xl border px-4 py-3 text-start transition-ui active:scale-[0.99]", current ? "border-fg bg-sunken" : "border-border bg-surface hover:bg-sunken")}
        >
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{text(option.name)}</span>
            {option.cue && <span className="block text-sm text-muted">{text(option.cue)}</span>}
          </span>
          {tag && <Tag tone={option.via === "alternative" ? "accent" : "neutral"}>{tag}</Tag>}
          {current && <Check className="size-5 shrink-0" strokeWidth={3} aria-hidden="true" />}
        </button>
      </li>
    );
  };

  return (
    <Sheet open onClose={onClose} title={t("workout.swap.title")} description={t("workout.swap.body")}>
      <div className="flex flex-col gap-4" data-testid="swap-sheet">
        {item.swapped && (
          <Button variant="secondary" size="lg" iconStart={<RotateCcw />} onClick={() => choose(null)} data-testid="swap-restore">
            {t("workout.swap.restore", { name: text(w.facts(item.originalExerciseId)?.name ?? item.name) })}
          </Button>
        )}
        {owner.length > 0 && (
          <section>
            <h3 className="font-sans text-sm font-bold text-muted">{t("workout.swap.owner")}</h3>
            <ul className="mt-2 flex flex-col gap-2">{owner.map((o) => row(o, t("workout.swap.owner.tag")))}</ul>
          </section>
        )}
        {variants.length > 0 && (
          <section>
            <h3 className="font-sans text-sm font-bold text-muted">{t("workout.swap.variant")}</h3>
            <p className="text-sm text-muted">{t("workout.swap.variant.body")}</p>
            <ul className="mt-2 flex flex-col gap-2">{variants.map((o) => row(o))}</ul>
          </section>
        )}
        <section>
          <h3 className="font-sans text-sm font-bold text-muted">{t("workout.swap.similar")}</h3>
          {library === null ? (
            <Skeleton className="mt-2 h-14 w-full rounded-xl" />
          ) : others.length === 0 ? (
            <p className="mt-1 text-sm text-muted">{t("workout.swap.none")}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">{others.map((o) => row(o))}</ul>
          )}
        </section>
      </div>
    </Sheet>
  );
}

/* ---------- حاسبة الصفائح ---------- */

interface PlateSheetProps {
  open: boolean;
  onClose: () => void;
  unit: Unit;
  initialG: number;
  barWeightG: number;
  userId: string;
}

export function PlateSheet(props: PlateSheetProps) {
  // القيم الأولية تُؤخذ عند الفتح فقط: المحتوى يُنشأ من جديد مع كل فتح.
  return props.open ? <PlateSheetBody {...props} /> : null;
}

function PlateSheetBody({ open, onClose, unit, initialG, barWeightG, userId }: PlateSheetProps) {
  const { t } = useT();
  const bars = unit === "kg" ? BAR_WEIGHTS_KG : BAR_WEIGHTS_LB;
  const [target, setTarget] = useState(() => {
    const step = unit === "kg" ? 2.5 : 5;
    return Math.round(fromGrams(initialG, unit) / step) * step;
  });
  const [bar, setBar] = useState<number>(() => {
    const v = fromGrams(barWeightG, unit);
    return [...bars].sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
  });
  const result = useMemo(() => calcPlates({ target: Math.max(target, bar), bar, unit }), [target, bar, unit]);
  const unitLabel = t(unit === "kg" ? "unit.kg" : "unit.lb");
  return (
    <Sheet open={open} onClose={onClose} title={t("workout.plates.title")} description={t("workout.plates.body")}>
      <div className="flex flex-col gap-4" data-testid="plate-sheet">
        <NumberStepper label={t("workout.plates.target")} value={target} onChange={setTarget} step={unit === "kg" ? 2.5 : 5} min={0} max={maxWeightField(unit)} unit={unitLabel} size="xl" />
        <SegmentedControl
          label={t("workout.plates.bar")}
          options={bars.map((b) => ({ value: b, label: `${b} ${unitLabel}` }))}
          value={bar}
          onChange={(value) => {
            setBar(value);
            void getRepo().saveSettings(userId, { barWeightG: Math.round(toGrams(value, unit)) }).catch(() => {});
          }}
        />
        <div className="rounded-xl bg-sunken p-4" data-testid="plates-result">
          <p className="text-sm font-bold text-muted">{t("workout.plates.perSide")}</p>
          {target <= bar ? (
            <p className="mt-1 font-display text-xl font-bold">{t("workout.plates.barOnly")}</p>
          ) : (
            <>
              <div className="mt-3 flex items-center justify-center gap-1" dir="ltr" aria-hidden="true">
                <span className="h-3 w-10 rounded-s-full bg-border-strong" />
                {result.perSide.flatMap((stack) =>
                  Array.from({ length: stack.count }, (_, i) => (
                    <span
                      key={`${stack.weight}-${i}`}
                      className="flex w-7 items-center justify-center rounded-md bg-fg font-display text-xs font-bold text-bg"
                      style={{ height: `${2.5 + Math.min(1, stack.weight / (unit === "kg" ? 25 : 45)) * 4}rem` }}
                    >
                      {stack.weight}
                    </span>
                  )),
                )}
                <span className="h-3 w-4 rounded-e-full bg-border-strong" />
              </div>
              <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 font-display text-lg font-bold">
                {result.perSide.map((stack) => (
                  <li key={stack.weight}>
                    <bdi dir="ltr" data-num="">
                      {stack.count} × {stack.weight}
                    </bdi>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!result.exact && target > bar && (
            <p className="mt-3 text-sm text-accent-ink" data-testid="plates-inexact">
              {t("workout.plates.inexact", { achieved: `${result.achieved} ${unitLabel}`, lower: `${result.lower} ${unitLabel}`, upper: `${result.upper} ${unitLabel}` })}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- مجموعات الإحماء ---------- */

interface WarmupSetsProps {
  w: Workout;
  item: PlanItem | null;
  workWeightG: number;
  onClose: () => void;
  onLog: (item: PlanItem, weightG: number, reps: number) => Promise<void>;
}

export function WarmupSetsSheet(props: WarmupSetsProps) {
  return props.item ? <WarmupSetsBody key={props.item.id} {...props} item={props.item} /> : null;
}

function WarmupSetsBody({ w, item, workWeightG, onClose, onLog }: WarmupSetsProps & { item: PlanItem }) {
  const { t } = useT();
  const unit = w.unit;
  const [work, setWork] = useState(() => Math.round(fromGrams(workWeightG, unit) * 2) / 2);
  const [logged, setLogged] = useState<number[]>([]);
  const facts = w.facts(item.exerciseId);
  const loadType = facts?.loadType ?? "machine";
  const sets = warmupSets({
    workWeightG: Math.round(toGrams(work, unit)),
    targetReps: item.target.kind === "reps" ? item.target.min : 8,
    loadType,
    settings: loadSettingsFor(loadType, unit, w.prefs.increments[item.exerciseId]),
    barWeightG: w.settings?.barWeightG ?? 20000,
  });
  const unitLabel = t(unit === "kg" ? "unit.kg" : "unit.lb");
  return (
    <Sheet open onClose={onClose} title={t("workout.warmup.title")} description={t("workout.warmup.body")}>
      <div className="flex flex-col gap-4" data-testid="warmup-sheet">
        <NumberStepper label={t("workout.warmup.work")} value={work} onChange={setWork} step={stepFor(loadType, unit, w.prefs.increments[item.exerciseId])} min={0} max={maxWeightField(unit)} unit={unitLabel} size="lg" />
        {sets.length === 0 ? (
          <p className="text-muted">{work > 0 ? t("workout.warmup.none") : t("workout.warmup.enter")}</p>
        ) : (
          <ol className="flex flex-col gap-2" data-testid="warmup-sets">
            {sets.map((set, i) => {
              const done = logged.includes(i);
              return (
                <li key={`${set.weightG}-${set.reps}`} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3">
                  <Flame className="size-5 shrink-0 text-accent-graphic" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <bdi dir="ltr" data-num="" className="font-display text-xl font-bold">
                      {formatWeight(set.weightG, unit)} × {set.reps}
                    </bdi>
                    <span className="ms-2 text-sm text-muted">
                      <Num value={Math.round(set.percent * 100)} />%
                    </span>
                  </span>
                  <Button
                    variant={done ? "ghost" : "secondary"}
                    size="md"
                    disabled={done}
                    iconStart={<Check strokeWidth={3} />}
                    onClick={async () => {
                      await onLog(item, set.weightG, set.reps);
                      setLogged((l) => [...l, i]);
                    }}
                    data-testid="warmup-log"
                  >
                    {done ? t("workout.warmup.logged") : t("workout.done")}
                  </Button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- الإحماء العام والتمدد ---------- */

export function GeneralWarmupList({ steps }: { steps: readonly PlanStep[] }) {
  const { t } = useT();
  const reason = useReasonText("kg");
  const focus = useMemo(() => {
    const out: PlanItem["primaryMuscles"] = [];
    for (const step of steps) for (const item of step.items) for (const m of item.primaryMuscles) if (!out.includes(m)) out.push(m);
    return out;
  }, [steps]);
  const plan = useMemo(() => generalWarmup({ focus, place: "gym", minutes: 5 }), [focus]);
  return (
    <ol className="divide-y divide-border" data-testid="general-warmup">
      {plan.steps.map((step, i) => (
        <li key={`${step.textKey}-${i}`} className="flex items-baseline justify-between gap-3 py-2.5">
          <span>{reason({ key: step.textKey as Parameters<typeof reason>[0]["key"] })}</span>
          <span className="shrink-0 font-display font-bold text-muted">{step.seconds ? t("workout.target.min", { n: Math.round(step.seconds / 60) }) : t("workout.target.repsFixed", { n: step.reps ?? 10 })}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- الأمان: ألم أو دوخة ---------- */

const SYMPTOM_LABEL: Record<RedFlag, MessageKey> = {
  sharp_pain: "workout.safety.sharp_pain",
  chest_pain: "workout.safety.chest_pain",
  dizziness: "workout.safety.dizziness",
  abnormal_breathlessness: "workout.safety.breathless",
  fainting: "workout.safety.fainting",
};

export function SafetySheet({ open, onClose, onStop }: { open: boolean; onClose: () => void; onStop: () => void }) {
  const { t } = useT();
  const reason = useReasonText("kg");
  const [symptoms, setSymptoms] = useState<RedFlag[]>([]);
  const [severe, setSevere] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSymptoms([]);
      setSevere(false);
    }
  }
  const result = screenSymptoms({ symptoms, severe, emergencyNumber: DEFAULT_EMERGENCY_NUMBER });
  const toggle = (flag: RedFlag) => setSymptoms((list) => (list.includes(flag) ? list.filter((f) => f !== flag) : [...list, flag]));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("workout.safety.title")}
      description={t("workout.safety.body")}
      footer={
        result.stopWorkout ? (
          <div className="flex flex-col gap-2">
            {result.action === "emergency" && (
              <a href={`tel:${DEFAULT_EMERGENCY_NUMBER}`} className="flex min-h-touch-lg items-center justify-center gap-2 rounded-lg bg-danger px-4 font-display text-lg font-bold text-on-danger" data-testid="safety-call">
                <Phone className="size-6" aria-hidden="true" />
                {t("workout.safety.call")} <Ltr>{DEFAULT_EMERGENCY_NUMBER}</Ltr>
              </a>
            )}
            <Button variant={result.action === "emergency" ? "secondary" : "danger"} size="lg" fullWidth onClick={onStop} data-testid="safety-stop">
              {t("workout.safety.stop")}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3" data-testid="safety-sheet">
        <ul className="flex flex-col gap-2">
          {RED_FLAGS.map((flag) => {
            const selected = symptoms.includes(flag);
            return (
              <li key={flag}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggle(flag)}
                  data-testid={`symptom-${flag}`}
                  className={cn("flex min-h-touch-lg w-full items-center gap-3 rounded-xl border px-4 text-start font-medium transition-ui", selected ? "border-danger bg-danger-soft" : "border-border bg-surface hover:bg-sunken")}
                >
                  <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", selected ? "border-danger bg-danger text-on-danger" : "border-border-strong")} aria-hidden="true">
                    {selected && <Check className="size-4" strokeWidth={3} />}
                  </span>
                  {t(SYMPTOM_LABEL[flag])}
                </button>
              </li>
            );
          })}
        </ul>
        {symptoms.length > 0 && <Toggle label={t("workout.safety.severe")} checked={severe} onChange={setSevere} />}
        {result.stopWorkout && (
          <div className="flex gap-3 rounded-xl bg-danger-soft p-4" role="alert" data-testid="safety-advice" data-action={result.action}>
            <AlertTriangle className="mt-0.5 size-6 shrink-0 text-danger" aria-hidden="true" />
            <div>
              <p className="font-bold">{reason(result.reasons[0])}</p>
              <p className="mt-1 text-sm text-muted">{t("workout.safety.notDiagnosis")}</p>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- قائمة التمرين: الإعدادات والخروج ---------- */

export function MenuSheet({
  open,
  onClose,
  w,
  item,
  onFinish,
  onDiscard,
}: {
  open: boolean;
  onClose: () => void;
  w: Workout;
  item: PlanItem | null;
  onFinish: () => void;
  onDiscard: () => void;
}) {
  const { t } = useT();
  const text = useText();
  const unit = w.unit;
  const facts = item ? w.facts(item.exerciseId) : undefined;
  const loadType = facts?.loadType ?? "machine";
  const currentStep = item ? stepFor(loadType, unit, w.prefs.increments[item.exerciseId]) : null;
  const unitLabel = t(unit === "kg" ? "unit.kg" : "unit.lb");
  return (
    <Sheet open={open} onClose={onClose} title={t("workout.menu.title")}>
      <div className="flex flex-col gap-4" data-testid="menu-sheet">
        <SegmentedControl
          label={t("workout.menu.unit")}
          options={[
            { value: "kg", label: t("unit.kg") },
            { value: "lb", label: t("unit.lb") },
          ]}
          value={unit}
          onChange={(value) => void getRepo().saveSettings(w.userId, { unit: value }).catch(() => {})}
        />
        {item && currentStep !== null && (
          <SegmentedControl
            label={t("workout.menu.increment", { name: text(item.name) })}
            options={STEP_CHOICES[unit].map((s) => ({ value: s, label: `${s} ${unitLabel}` }))}
            value={STEP_CHOICES[unit].includes(currentStep) ? currentStep : null}
            onChange={(value) => w.savePrefs({ increments: { ...w.prefs.increments, [item.exerciseId]: Math.round(toGrams(value, unit)) } })}
          />
        )}
        <Toggle label={t("workout.menu.sound")} hint={t("workout.menu.sound.hint")} checked={w.prefs.sound} onChange={(sound) => w.savePrefs({ sound })} />
        {typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && <Toggle label={t("workout.menu.vibrate")} checked={w.prefs.vibrate} onChange={(vibrate) => w.savePrefs({ vibrate })} />}
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <Button size="lg" fullWidth iconStart={<Check strokeWidth={3} />} onClick={onFinish} data-testid="menu-finish">
            {t("workout.finish")}
          </Button>
          <Button variant="ghost" size="md" onClick={onDiscard} data-testid="menu-discard">
            {t("workout.discard")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- قائمة التمارين: القفز لأي تمرين ---------- */

export function StepsSheet({ open, onClose, steps, sets, current, onPick }: { open: boolean; onClose: () => void; steps: readonly PlanStep[]; sets: readonly SetLog[]; current: number; onPick: (index: number) => void }) {
  const { t } = useT();
  const text = useText();
  return (
    <Sheet open={open} onClose={onClose} title={t("workout.steps.title")}>
      <ol className="flex flex-col gap-2" data-testid="steps-sheet">
        {steps.map((step, index) => {
          const total = step.kind === "circuit" || step.kind === "interval" ? step.rounds : Math.max(...step.items.map((i) => i.sets));
          const done =
            step.kind === "circuit"
              ? sets.filter((s) => s.exerciseId === `block:${step.blockId}`).length
              : Math.min(...step.items.map((it) => sets.filter((s) => s.itemId === it.id && s.kind === "work").length));
          const complete = done >= total;
          const label = step.kind === "circuit" ? t("workout.kind.circuit") : step.items.map((i) => text(i.name)).join(" + ");
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onPick(index)}
                aria-current={index === current ? "step" : undefined}
                data-testid={`step-pick-${index}`}
                data-kind={step.kind}
                className={cn("flex min-h-touch-lg w-full items-center gap-3 rounded-xl border px-4 py-2 text-start transition-ui", index === current ? "border-fg bg-sunken" : "border-border bg-surface hover:bg-sunken")}
              >
                <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold", complete ? "bg-success text-bg" : "bg-sunken text-muted")}>
                  {complete ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : <Num value={index + 1} />}
                </span>
                <span className="min-w-0 flex-1 font-medium">{label}</span>
                <bdi dir="ltr" data-num="" className="shrink-0 font-display font-bold text-muted">
                  {Math.min(done, total)}/{total}
                </bdi>
                {step.kind === "superset" && <ArrowLeftRight className="size-4 shrink-0 text-muted" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}
