"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeftRight, BookOpen, Check, Flame, Lightbulb, Plus, Video } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Skeleton, Tag, cn, useToast } from "@/components/ui";
import { ChalkBurst, flyFrom } from "@/components/ui/motion";
import { useLastPerformances } from "@/lib/db/hooks";
import type { SetLog } from "@/lib/domain/types";
import { MACHINE_BOUND_LOAD_TYPES } from "@/lib/engine";
import { Ltr, useT } from "@/lib/i18n/react";
import { useFigureSex } from "@/lib/session/settings";
import { entryFields, loadSettingsFor, type EntryFields } from "@/lib/workout/entry";
import { doneCount, requiredSets, type PlanItem, type PlanStep } from "@/lib/workout/plan";
import { exerciseHistory, lastPerformanceOptions } from "@/lib/workout/session";
import { suggestAfterSet, suggestToday } from "@/lib/workout/suggest";
import { logSetNow, type SetValues } from "./actions";
import { LastTime } from "./last-time";
import { SetEntry, type EntryDefaults } from "./set-entry";
import { MusclePair, SetValue, muscleNames, restText, rirText, targetText, useReasonText, useText } from "./shared";
import type { Workout } from "./use-workout";
import { saveSessionDraft } from "./use-workout";
import { videoSupported } from "./video";

export interface PanelCallbacks {
  onLogged: (step: PlanStep, item: PlanItem, set: SetLog) => void;
  onSwap: (item: PlanItem) => void;
  onPlates: (weightG: number) => void;
  onWarmup: (item: PlanItem, workWeightG: number) => void;
  onVoice: (apply: (v: { weight: number | null; reps: number | null; rir: number | null }) => void) => void;
  onVideo: (item: PlanItem) => void;
  onEdit: (set: SetLog) => void;
}

/** معلومات التمرين وما يُسجَّل له: اسم، تنبيه المالك، اقتراح اليوم وسببه، المجموعات المسجلة، والخانات. */
export function useExercisePanel({
  w,
  step,
  item,
  callbacks,
  active = true,
  heading = "h1",
  showAside = true,
}: {
  w: Workout;
  step: PlanStep;
  item: PlanItem;
  callbacks: PanelCallbacks;
  /** في السوبر ست: التمرين الذي عليه الدور فقط يعرض الخانات. */
  active?: boolean;
  heading?: "h1" | "h2";
  showAside?: boolean;
}) {
  const { t, locale } = useT();
  const text = useText();
  const toast = useToast();
  const sex = useFigureSex();
  const session = w.session!;
  const facts = w.facts(item.exerciseId);
  const loadType = facts?.loadType ?? "machine";
  const equipment = facts?.equipment;
  const hasWeight = useMemo(() => entryFields(item.target, { loadType, equipment: equipment ?? [] }, false).weight, [item.target, loadType, equipment]);
  const machineBound = MACHINE_BOUND_LOAD_TYPES.includes(loadType);
  const perfOpts = useMemo(() => lastPerformanceOptions(session, loadType), [session, loadType]);
  const performances = useLastPerformances(w.userId, item.exerciseId, 5, perfOpts);
  const allHistory = useLiveQuery(() => exerciseHistory(w.userId, item.exerciseId), [w.userId, item.exerciseId], undefined);
  const priorSets = useMemo(() => (allHistory ?? []).filter((s) => s.sessionId !== session.id && s.deletedAt === null && (!machineBound || s.gymId === session.gymId)), [allHistory, session.id, session.gymId, machineBound]);

  const itemSets = useMemo(() => w.sets.filter((s) => s.itemId === item.id), [w.sets, item.id]);
  const workSets = itemSets.filter((s) => s.kind === "work");
  const done = doneCount(w.sets, item.id);
  const required = requiredSets(step, item);
  const [extra, setExtra] = useState(false);
  const complete = done >= required && !extra;

  const incrementG = w.prefs.increments[item.exerciseId];
  const loadSettings = useMemo(() => loadSettingsFor(loadType, w.unit, incrementG), [loadType, w.unit, incrementG]);
  const reasonText = useReasonText(w.unit, (id) => w.facts(id)?.name);

  const today = useMemo(
    () => (performances === undefined ? null : suggestToday({ item, loadType, lastSets: performances[0]?.sets ?? null, loadFactor: w.plan?.adjust.loadFactor ?? 1, settings: loadSettings })),
    [performances, item, loadType, w.plan?.adjust.loadFactor, loadSettings],
  );
  const prev = workSets[workSets.length - 1];
  const next = useMemo(() => (prev && prev.reps !== null ? suggestAfterSet({ item, loadType, prev, settings: loadSettings }) : null), [prev, item, loadType, loadSettings]);

  const defaults: EntryDefaults = useMemo(() => {
    if (prev) {
      const weightG = next?.weightG ?? prev.weightG;
      // نفس وزن المجموعة السابقة وبنفس الوحدة: نعرض ما كتبه المستخدم حرفيًا بدل تقريبه لخطوة العرض.
      const keepEntered = weightG !== null && weightG === prev.weightG && prev.enteredUnit === w.unit && typeof prev.enteredValue === "number";
      return {
        weightG,
        ...(keepEntered ? { weightField: prev.enteredValue as number } : {}),
        reps: prev.reps ?? (item.target.kind === "reps" ? item.target.min : null),
        rir: item.rir ?? null,
        durationSec: prev.durationSec ?? (item.target.kind === "time" ? item.target.seconds : null),
        distanceM: prev.distanceM ?? (item.target.kind === "distance" ? item.target.meters : null),
      };
    }
    const stationWeight = w.plan?.stationWeights[item.id];
    return {
      weightG: today?.weightG ?? stationWeight ?? null,
      reps: today?.reps ?? (item.target.kind === "reps" ? item.target.min : null),
      rir: item.rir ?? null,
      durationSec: today?.durationSec ?? (item.target.kind === "time" ? item.target.seconds : null),
      distanceM: today?.distanceM ?? (item.target.kind === "distance" ? item.target.meters : null),
    };
  }, [prev, next, today, item, w.plan?.stationWeights, w.unit]);

  const lastWeightG = prev?.weightG ?? performances?.[0]?.top?.weightG ?? null;
  const stored = w.ui.fields[item.id];
  const { setUi } = w;

  const onStore = useCallback(
    (fields: NonNullable<typeof stored>) => {
      setUi((ui) => ({ ...ui, fields: { ...ui.fields, [item.id]: fields } }));
      saveSessionDraft(w.userId, session.id, { exerciseId: item.exerciseId, itemId: item.id, setIndex: done, weightText: String(fields.weight ?? ""), repsText: String(fields.reps ?? "") });
    },
    [setUi, item.id, item.exerciseId, w.userId, session.id, done],
  );

  // طيران شريحة المجموعة من زر «تم» إلى صف المجموعات: نحفظ مكان الزر قبل الحفظ،
  // وعند ظهور الشريحة الجديدة (من القاعدة) تطير من هناك وتستقر. المجموعة محفوظة قبل أي حركة.
  const listRef = useRef<HTMLOListElement>(null);
  const flyRef = useRef<{ rect: DOMRect; count: number } | null>(null);
  const [burst, setBurst] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const pending = flyRef.current;
    if (!pending || itemSets.length <= pending.count) return;
    flyRef.current = null;
    const chip = listRef.current?.lastElementChild?.firstElementChild;
    if (chip instanceof HTMLElement) flyFrom(chip, pending.rect);
  }, [itemSets.length]);

  const onLog = async (values: SetValues, fields: EntryFields) => {
    const origin = [...document.querySelectorAll<HTMLElement>("[data-fly-origin]")].find((el) => el.offsetParent !== null)?.getBoundingClientRect() ?? null;
    if (origin) flyRef.current = { rect: origin, count: itemSets.length };
    try {
      const { set, prs } = await logSetNow({
        sessionId: session.id,
        gymId: session.gymId,
        userId: w.userId,
        unit: w.unit,
        item,
        loadType,
        fields,
        values,
        setIndex: itemSets.length,
        priorSets,
      });
      setUi((ui) => {
        const rest = { ...ui.fields };
        delete rest[item.id];
        return { ...ui, fields: rest };
      });
      setExtra(false);
      if (prs.length > 0) {
        toast.show({ tone: "success", message: reasonText(prs[0].reason) });
        // رقم قياسي: انفجار طباشير قصير من مكان الزر (لا يلتقط اللمس، ويتوقف بأي لمسة).
        if (origin) setBurst({ x: origin.left + origin.width / 2, y: origin.top + origin.height / 2 });
      }
      callbacks.onLogged(step, item, set);
    } catch {
      flyRef.current = null;
      toast.show({ tone: "danger", message: t("workout.log.error") });
    }
  };

  const Heading = heading;
  const name = text(item.name);
  const rirLine = rirText(t, item);
  const currentWeightG = stored?.weight !== undefined ? Math.round(stored.weight * (w.unit === "kg" ? 1000 : 453.59237)) : (defaults.weightG ?? 0);

  const info = (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          {item.kindLabel && (
            <Tag tone="neutral" className="max-lg:hidden">
              {text(item.kindLabel)}
            </Tag>
          )}
          {item.swapped && (
            <Tag tone="info" icon={<ArrowLeftRight />}>
              {t("workout.swapped")}
            </Tag>
          )}
          {step.kind === "superset" && <Tag tone="accent">{t("workout.kind.superset")}</Tag>}
        </div>
        <Heading className={cn("mt-1 pb-[0.1em] font-black", heading === "h1" ? "text-3xl lg:text-4xl" : "text-2xl")} data-testid="exercise-name">
          {name}
        </Heading>
        {facts && locale === "ar" && facts.name.en && (
          <p className="text-sm text-muted">
            <Ltr>{facts.name.en}</Ltr>
          </p>
        )}
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-muted" data-testid="exercise-target">
          <bdi className="font-display text-2xl font-black text-fg">
            {required} × {targetText(t, item.target)}
          </bdi>
          {step.kind === "straight" && item.restSec > 0 && <span>{t("workout.restShort", { rest: restText(t, item.restSec, item.restRangeSec) })}</span>}
          {rirLine && <span>{rirLine}</span>}
        </p>
        {item.sets !== item.plannedSets && step.kind !== "circuit" && (
          <p className="mt-1 text-sm text-accent-ink" data-testid="readiness-applied">
            {t("workout.readinessSets", { planned: item.plannedSets, now: item.sets })}
          </p>
        )}
      </div>

      {item.cue && (
        <p className="flex gap-2 rounded-xl bg-sunken p-3" data-testid="exercise-cue" dir="auto">
          <Lightbulb className="mt-0.5 size-5 shrink-0 text-accent-graphic" aria-hidden="true" />
          <span>{text(item.cue)}</span>
        </p>
      )}
      {item.note && (
        <p className="text-sm text-muted" dir="auto">
          {text(item.note)}
        </p>
      )}
      {(item.noFailure || item.lastSetNearFailure) && <p className="text-sm text-muted">{item.noFailure ? t("workout.noFailure") : t("workout.lastSetNearFailure")}</p>}
    </div>
  );

  const suggestion =
    // بند بلا وزن وبلا سجل سابق: الهدف المكتوب يكفي، ولا نعرض نص اختيار الوزن.
    active && !complete && (next || (today && (hasWeight || (performances?.length ?? 0) > 0))) ? (
      <div className="plate rounded-xl px-3 py-2.5" data-testid="suggestion">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-bold text-muted">{prev ? t("workout.suggest.next") : t("workout.suggest.today")}</p>
        {!prev && today && (today.weightG !== null || today.reps !== null || today.durationSec !== null || today.distanceM !== null) && (
          <p className="font-display text-xl font-extrabold" data-testid="suggestion-value">
            <SetValue set={{ weightG: today.weightG, enteredValue: null, enteredUnit: null, reps: today.reps, durationSec: today.durationSec, distanceM: today.distanceM }} unit={w.unit} />
          </p>
        )}
        {prev && next && next.weightG !== null && next.weightG > 0 && (
          <p className="font-display text-xl font-extrabold" data-testid="suggestion-value">
            <SetValue set={{ weightG: next.weightG, enteredValue: null, enteredUnit: null, reps: null, durationSec: null, distanceM: null }} unit={w.unit} />
          </p>
        )}
        </div>
        <p className="mt-0.5 text-sm leading-snug" data-testid="suggestion-reason">
          {reasonText(prev && next ? next.reason : today!.reason)}
        </p>
        {!prev && today?.readinessApplied && <p className="mt-0.5 text-sm text-accent-ink">{t("workout.suggest.readiness", { pct: Math.round((1 - (w.plan?.adjust.loadFactor ?? 1)) * 100) })}</p>}
      </div>
    ) : null;

  const logged = itemSets.length > 0 && (
    <>
    <ol ref={listRef} className="flex flex-wrap gap-2" aria-label={t("workout.logged")} data-testid={`logged-${item.id}`}>
      {itemSets.map((set) => (
        <li key={set.id}>
          <button
            type="button"
            onClick={() => callbacks.onEdit(set)}
            data-testid="logged-set"
            aria-label={t("workout.edit.open", { n: set.setIndex + 1 })}
            className={cn(
              "flex min-h-touch items-center gap-2 rounded-lg border px-3 press",
              set.kind === "warmup" ? "border-dashed border-border-strong text-muted" : "border-transparent bg-success-soft shadow-plate",
            )}
          >
            {set.kind === "warmup" ? <Flame className="size-4" aria-hidden="true" /> : <Check className="size-4 text-success" strokeWidth={3} aria-hidden="true" />}
            <SetValue set={set} unit={w.unit} className="font-display text-lg font-bold" />
            {set.isPR && <span className="size-2.5 rounded-full bg-accent shadow-glow" aria-label={t("workout.pr")} />}
          </button>
        </li>
      ))}
    </ol>
    {burst && <ChalkBurst origin={burst} kind="pr" onDone={() => setBurst(null)} />}
    </>
  );

  const tools = (
    <div className="flex flex-wrap gap-2">
      {step.kind !== "circuit" && (
        <Button variant="secondary" size="md" iconStart={<ArrowLeftRight />} onClick={() => callbacks.onSwap(item)} data-testid="swap-open">
          {t("workout.swap.open")}
        </Button>
      )}
      {item.warmupSets && done === 0 && (
        <Button variant="secondary" size="md" iconStart={<Flame />} onClick={() => callbacks.onWarmup(item, currentWeightG)} data-testid="warmup-open">
          {t("workout.warmup.open")}
        </Button>
      )}
      {videoSupported() && (
        <Button variant="secondary" size="md" iconStart={<Video />} onClick={() => callbacks.onVideo(item)} data-testid="video-open">
          {t("workout.video.open")}
        </Button>
      )}
    </div>
  );

  const entry =
    active &&
    (performances === undefined ? (
      <Skeleton className="h-64 w-full rounded-xl" />
    ) : complete ? (
      <div className="flex animate-pop-in flex-col gap-2 rounded-xl bg-success-soft p-4 shadow-plate" data-testid="item-complete">
        <p className="flex items-center gap-2 font-bold text-success">
          <Check className="size-5 animate-stamp" strokeWidth={3} aria-hidden="true" />
          {t("workout.itemComplete", { n: done })}
        </p>
        <Button variant="ghost" size="md" iconStart={<Plus />} onClick={() => setExtra(true)} className="self-start" data-testid="extra-set">
          {t("workout.extraSet")}
        </Button>
      </div>
    ) : (
      <SetEntry
        key={`${item.id}:${item.exerciseId}:${itemSets.length}:${w.unit}:${stored?.voiceAt ?? 0}`}
        item={item}
        facts={facts}
        unit={w.unit}
        barWeightG={w.settings?.barWeightG ?? 20000}
        incrementG={incrementG}
        setNumber={done + 1}
        totalSets={Math.max(required, done + 1)}
        setWord={step.kind === "interval" || step.kind === "circuit" ? "round" : "set"}
        defaults={defaults}
        stored={stored}
        onStore={onStore}
        lastWeightG={lastWeightG}
        stopwatch={w.ui.stopwatch}
        onStopwatch={(stopwatch) => setUi((ui) => ({ ...ui, stopwatch }))}
        onLog={onLog}
        haptics={w.prefs.vibrate}
        onPlates={callbacks.onPlates}
        onVoice={() =>
          callbacks.onVoice((v) => {
            const current = w.ui.fields[item.id] ?? {};
            setUi((ui) => ({
              ...ui,
              fields: { ...ui.fields, [item.id]: { ...current, ...(v.weight !== null ? { weight: v.weight } : {}), ...(v.reps !== null ? { reps: v.reps } : {}), ...(v.rir !== null ? { rir: v.rir } : {}), voiceAt: Date.now() } },
            }));
          })
        }
      />
    ));

  const aside = showAside && (
    <div className="flex flex-col gap-5">
      <LastTime performances={performances} unit={w.unit} machineBound={machineBound} />
      <section aria-label={t("today.muscles")} className="flex flex-wrap items-center gap-4">
        <MusclePair sex={sex} primary={item.primaryMuscles} secondary={item.secondaryMuscles} label={t("today.body.alt", { muscles: muscleNames(item.primaryMuscles, locale) })} className="h-36 w-36 max-w-full shrink-0 rounded-xl bg-sunken p-2" />
        <dl className="min-w-0 text-sm">
          <dt className="text-muted">{t("today.muscles.primary")}</dt>
          <dd className="font-medium">{muscleNames(item.primaryMuscles, locale) || "–"}</dd>
          {item.secondaryMuscles.length > 0 && (
            <>
              <dt className="mt-2 text-muted">{t("today.muscles.secondary")}</dt>
              <dd className="font-medium">{muscleNames(item.secondaryMuscles, locale)}</dd>
            </>
          )}
        </dl>
      </section>
      {facts?.images && facts.images.length > 0 && (
        <ul className="grid grid-cols-2 gap-2" aria-label={t("workout.images")}>
          {facts.images.slice(0, 2).map((src) => (
            <li key={src} className="overflow-hidden rounded-xl bg-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element -- صور التمارين ملفات ثابتة محلية بمقاسات معروفة */}
              <img src={src} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
            </li>
          ))}
        </ul>
      )}
      {facts && (
        <Link href={`/library/${facts.id}`} className="flex min-h-touch items-center gap-2 self-start rounded-md font-medium underline decoration-border-strong underline-offset-4 hover:decoration-fg" data-testid="library-link">
          <BookOpen className="size-5" aria-hidden="true" />
          {t("workout.libraryLink")}
        </Link>
      )}
    </div>
  );

  return { info, suggestion, logged, tools, entry, aside, complete, done, required, name };
}
