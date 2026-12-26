"use client";

import { Calculator, Check, Mic, Pause, Play, Timer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, NumberStepper, cn } from "@/components/ui";
import { haptic } from "@/components/ui/motion";
import type { LoadType, Unit } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { checkReps, checkWeight, formatWeight } from "@/lib/units";
import { entryFields, gramsToField, stepFor, type EntryFields } from "@/lib/workout/entry";
import { useNow } from "@/lib/workout/hooks";
import type { ExerciseFacts, PlanItem } from "@/lib/workout/plan";
import { unlockAudio } from "@/lib/workout/sound";
import type { WorkoutUi } from "@/lib/workout/store";
import { elapsedSec } from "@/lib/workout/timer";
import { gramsOf, type SetValues } from "./actions";
import { Clock, maxWeightField } from "./shared";
import { speechSupported } from "./voice";

export interface EntryDefaults {
  weightG: number | null;
  /** القيمة كما كتبها المستخدم في المجموعة السابقة بنفس الوحدة: تُعرض كما هي (22.3 لا تصير 22.25). */
  weightField?: number;
  reps: number | null;
  rir: number | null;
  durationSec: number | null;
  distanceM: number | null;
}

type StoredFields = NonNullable<WorkoutUi["fields"][string]>;

export interface SetEntryProps {
  item: PlanItem;
  facts: ExerciseFacts | undefined;
  unit: Unit;
  barWeightG: number;
  incrementG: number | undefined;
  /** رقم المجموعة القادمة (1-based) وعدد المطلوب. */
  setNumber: number;
  totalSets: number;
  setWord: "set" | "round";
  defaults: EntryDefaults;
  /** قيم غير محفوظة من قبل إعادة التحميل. */
  stored: StoredFields | undefined;
  onStore: (fields: StoredFields) => void;
  /** آخر وزن معروف لنفس التمرين (لكشف الأخطاء المطبعية). */
  lastWeightG: number | null;
  stopwatch: WorkoutUi["stopwatch"];
  onStopwatch: (stopwatch: WorkoutUi["stopwatch"]) => void;
  onLog: (values: SetValues, fields: EntryFields) => Promise<void>;
  onPlates?: (weightG: number) => void;
  onVoice?: () => void;
  /** زر ثانوي (في السوبر ست: لا شيء). */
  compact?: boolean;
  doneLabel?: string;
  /** اهتزاز التأكيد (من إعداد الاهتزاز في التمرين). */
  haptics?: boolean;
}

const RIR_CHOICES = [0, 1, 2, 3, 4] as const;

function initial(defaults: EntryDefaults, stored: StoredFields | undefined, unit: Unit): SetValues {
  return {
    weight: stored?.weight ?? defaults.weightField ?? gramsToField(defaults.weightG, unit),
    reps: stored?.reps ?? defaults.reps ?? 0,
    rir: stored?.rir !== undefined ? stored.rir : defaults.rir,
    durationSec: stored?.durationSec ?? defaults.durationSec ?? 0,
    distanceM: stored?.distanceM ?? defaults.distanceM ?? 0,
  };
}

/**
 * خانات تسجيل مجموعة واحدة: معبأة مسبقًا، وزر «تم» واحد كبير.
 * ما يكتبه المستخدم يُحفظ في حالة الجلسة قبل الضغط، فلا يضيع بإغلاق الصفحة.
 */
/** بعد تسجيل مجموعة يُقفل زر «تم» لحظة: ضغطتان متتاليتان لا تسجلان مجموعتين. */
const RELOG_LOCK_MS = 1200;
let lastLoggedAt = 0;

export function SetEntry(props: SetEntryProps) {
  const { item, facts, unit, defaults, stored, onStore, onLog } = props;
  const { t } = useT();
  const loadType: LoadType = facts?.loadType ?? "machine";
  const fields = useMemo(() => entryFields(item.target, facts, true), [item.target, facts]);
  const [values, setValues] = useState<SetValues>(() => initial(defaults, stored, unit));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "weight" | "reps" | "zero"; text: string }>(null);
  const busyRef = useRef(false);
  const [locked, setLocked] = useState(() => Date.now() - lastLoggedAt < RELOG_LOCK_MS);
  useEffect(() => {
    if (!locked) return;
    const left = Math.max(0, RELOG_LOCK_MS - (Date.now() - lastLoggedAt));
    const timer = window.setTimeout(() => setLocked(false), left);
    return () => window.clearTimeout(timer);
  }, [locked]);

  const change = (patch: Partial<SetValues>) => {
    const next = { ...values, ...patch };
    setValues(next);
    onStore({ weight: next.weight, reps: next.reps, rir: next.rir, durationSec: next.durationSec, distanceM: next.distanceM });
  };

  const running = props.stopwatch?.itemId === item.id ? props.stopwatch : null;
  const now = useNow(running !== null, 250);
  const runningSec = running ? elapsedSec(running.startedAt, now) : 0;

  const step = stepFor(loadType, unit, props.incrementG);
  const unitLabel = t(unit === "kg" ? "unit.kg" : "unit.lb");
  const weightG = gramsOf(values.weight, unit);

  const save = async (force: boolean) => {
    if (busyRef.current || Date.now() - lastLoggedAt < RELOG_LOCK_MS) return;
    unlockAudio();
    const final: SetValues = running ? { ...values, durationSec: Math.max(1, runningSec) } : values;
    if (!force) {
      if (fields.weight && fields.reps && final.weight === 0 && loadType !== "bodyweight_plus" && loadType !== "assisted") {
        setConfirm({ kind: "zero", text: t("workout.check.zero") });
        return;
      }
      if (fields.weight && final.weight > 0) {
        const check = checkWeight({ weightG: gramsOf(final.weight, unit), lastWeightG: props.lastWeightG, loadType });
        if (check.suspicious) {
          const shown = formatWeight(gramsOf(final.weight, unit), unit, { withUnit: true });
          const last = props.lastWeightG ? formatWeight(props.lastWeightG, unit, { withUnit: true }) : "";
          setConfirm({
            kind: "weight",
            text: (check.reason === "jump_up" || check.reason === "jump_down") && last ? t("workout.check.jump", { weight: shown, last }) : t("workout.check.bounds", { weight: shown }),
          });
          return;
        }
      }
      if (fields.reps && !checkReps(final.reps)) {
        setConfirm({ kind: "reps", text: t("workout.check.reps", { n: final.reps }) });
        return;
      }
    }
    busyRef.current = true;
    // ردّ لمسي فوري مع الضغطة؛ الحفظ يبدأ في نفس اللحظة ولا ينتظر أي حركة.
    haptic("success", props.haptics ?? true);
    setBusy(true);
    setConfirm(null);
    try {
      if (running) props.onStopwatch(null);
      await onLog(final, fields);
      lastLoggedAt = Date.now();
      setLocked(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // الخانات تتغير مع رقم المجموعة: المكوّن يُعاد إنشاؤه بمفتاح من الأب.
  useEffect(() => {
    busyRef.current = false;
  }, []);

  const valid = (!fields.reps || values.reps > 0) && (!fields.duration || values.durationSec > 0 || running !== null) && (!fields.distance || values.distanceM > 0);
  const setLabel = props.setWord === "round" ? t("workout.roundOf", { n: props.setNumber, total: props.totalSets }) : t("workout.setOf", { n: props.setNumber, total: props.totalSets });

  return (
    <div className="flex flex-col gap-2.5" data-testid={`entry-${item.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <div className="flex items-center gap-3">
          <p className="font-display text-lg font-bold" data-testid="set-label">
            {setLabel}
          </p>
          {/* أقراص المجموعات: المنجز ممتلئ، الحالية زعفرانية، الباقي فارغ. المعنى نفسه في النص المجاور. */}
          {props.totalSets <= 8 && (
            <span className="flex items-center gap-1" aria-hidden="true" data-testid="set-dots">
              {Array.from({ length: props.totalSets }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "rounded-full transition-[transform,background-color] duration-(--dur-base) ease-spring",
                    i < props.setNumber - 1 ? "size-2.5 bg-success" : i === props.setNumber - 1 ? "size-3.5 bg-accent-graphic shadow-glow" : "size-2.5 border border-border-strong",
                  )}
                />
              ))}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1">
          {fields.usesBar && props.onPlates && (
            <Button variant="ghost" size="md" iconStart={<Calculator />} onClick={() => props.onPlates?.(weightG)} data-testid="plates-open">
              {t("workout.plates")}
            </Button>
          )}
          {props.onVoice && speechSupported() && (
            <Button variant="ghost" size="md" iconStart={<Mic />} onClick={props.onVoice} data-testid="voice-open">
              {t("workout.voice")}
            </Button>
          )}
        </div>
      </div>

      {fields.weight && fields.loadLabel && (
        <div>
          <NumberStepper
            label={t(fields.loadLabel)}
            value={values.weight}
            onChange={(weight) => change({ weight })}
            step={step}
            min={0}
            max={maxWeightField(unit)}
            unit={unitLabel}
            size="xl"
          />
          <p className="mt-1 text-sm text-muted" data-testid="load-hint">
            {loadType === "assisted"
              ? t("workout.load.assisted.hint")
              : loadType === "barbell_total"
                ? t(facts?.equipment.includes("smith") ? "workout.load.smith.hint" : "workout.load.bar.hint", { bar: formatWeight(props.barWeightG, unit, { withUnit: true }) })
                : loadType === "dumbbell_each" && values.weight > 0
                  ? t("workout.load.each.hint", { total: formatWeight(weightG * 2, unit, { withUnit: true }) })
                  : loadType === "bodyweight_plus"
                    ? t("workout.load.bodyweight_plus.hint")
                    : t("workout.step.hint", { step: `${step} ${unitLabel}` })}
          </p>
        </div>
      )}

      {fields.reps && (
        <NumberStepper label={item.target.kind === "reps" && item.target.perSide ? t("workout.field.repsPerSide") : t("workout.field.reps")} value={values.reps} onChange={(reps) => change({ reps })} step={1} min={0} max={999} size={fields.weight ? "lg" : "xl"} />
      )}

      {fields.distance && <NumberStepper label={t("workout.field.distance")} value={values.distanceM} onChange={(distanceM) => change({ distanceM })} step={item.target.kind === "distance" && item.target.meters >= 200 ? 50 : 5} min={0} max={99999} unit={t("workout.unit.m")} size={fields.weight ? "lg" : "xl"} />}

      {fields.duration && (
        <div className="flex flex-col gap-2">
          {running ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-sunken p-4" role="timer" aria-label={t("workout.field.duration")}>
              <Clock seconds={runningSec} className="text-5xl" />
              <Button variant="secondary" size="lg" iconStart={<Pause />} onClick={() => { change({ durationSec: Math.max(1, runningSec) }); props.onStopwatch(null); }} data-testid="stopwatch-stop">
                {t("workout.stopwatch.stop")}
              </Button>
            </div>
          ) : (
            <>
              <NumberStepper label={t("workout.field.duration")} value={values.durationSec} onChange={(durationSec) => change({ durationSec })} step={item.target.kind === "time" && item.target.seconds >= 120 ? 30 : 5} min={0} max={36000} unit={t("unit.sec.short")} size="xl" />
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-muted">
                  <Clock seconds={values.durationSec} className="text-base font-bold" />
                </p>
                <Button variant="secondary" size="md" iconStart={<Timer />} onClick={() => { unlockAudio(); props.onStopwatch({ itemId: item.id, startedAt: Date.now() }); }} data-testid="stopwatch-start">
                  {t("workout.stopwatch.start")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {fields.rir && (
        <fieldset>
          <legend className="text-sm font-medium text-muted">{t("workout.field.rir")}</legend>
          <div className="mt-1.5 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={t("workout.field.rir")}>
            {RIR_CHOICES.map((n) => {
              const selected = values.rir === n;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`rir-${n}`}
                  onClick={() => change({ rir: selected ? null : n })}
                  className={cn(
                    "flex min-h-touch items-center justify-center rounded-full border font-display text-lg font-bold tabular-nums press",
                    selected ? "border-fg bg-fg text-bg shadow-e1" : "border-transparent bg-raised text-fg shadow-plate hover:bg-sunken",
                  )}
                >
                  <Num value={n} />
                  {n === 4 && <span aria-hidden="true">+</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* الزر يبقى عند الإبهام حتى لو الخانات تحت حد الشاشة. */}
      <div className="sticky bottom-0 z-10 -mx-4 bg-bg/90 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <div className="relative" data-fly-origin="">
          {/* بعد التسجيل (مدة القفل): الزر يتحول لعلامة صح تُرسم، وحلقة تتسع منه. ردّ فعل بعد الحفظ لا قبله. */}
          {locked && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl border-4 border-success opacity-0" style={{ animation: "press-pulse 520ms var(--ease-exit)" }} data-testid="log-pulse" />}
          <Button
            size="xl"
            fullWidth
            loading={busy}
            disabled={!valid || locked}
            data-locked={locked || undefined}
            iconStart={
              running ? (
                <Play fill="currentColor" />
              ) : locked ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12.5l5 5L20 6.5" pathLength={1} strokeDasharray={1} style={{ animation: "draw var(--dur-slow) var(--ease-standard) 60ms backwards" }} />
                </svg>
              ) : (
                <Check strokeWidth={3} />
              )
            }
            className="data-locked:disabled:bg-success-soft data-locked:disabled:text-success"
            onClick={() => void save(false)}
            data-testid="log-set"
          >
            {props.doneLabel ?? t("workout.done")}
          </Button>
        </div>
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        alert
        title={t("workout.check.title")}
        description={confirm?.text}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => setConfirm(null)} data-testid="check-fix">
              {t("workout.check.fix")}
            </Button>
            <Button size="lg" onClick={() => void save(true)} data-testid="check-save">
              {t("workout.check.save")}
            </Button>
          </>
        }
      />
    </div>
  );
}
