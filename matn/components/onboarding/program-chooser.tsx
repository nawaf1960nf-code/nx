"use client";

import Link from "next/link";
import { CalendarCheck, Check, CircleAlert, Sparkles, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, SegmentedControl, Surface, Tag, Toggle, cn, useToast } from "@/components/ui";
import { useReasonText, useText } from "@/components/workout/shared";
import type { ISODate, Program } from "@/lib/domain/types";
import type { Reason } from "@/lib/engine";
import { loadExerciseIndex } from "@/lib/exercises";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import {
  buildCoachProgram,
  canStartProgram,
  clearanceOf,
  COACH_PROGRAM_ID,
  firstMissingRequired,
  isMinor,
  personalizeProgram,
  rankPrograms,
  recommendPrograms,
  type AdaptSwap,
  type FitReason,
  type OnboardingProfile,
  type ProgramFit,
} from "@/lib/onboarding";
import { currentWeek, getBuiltinPrograms, weekPlan } from "@/lib/programs";
import { builtinMeta, builtinProgramInVoice, untrainedNote } from "@/lib/programs/builtin";
import { useFigureSex, useUnit } from "@/lib/session/settings";
import { dateForDisplay } from "@/lib/workout/dates";
import { activateProgram } from "@/lib/workout/program-state";
import { StartDatePicker } from "@/components/today/start-date";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { ClearanceGate } from "./clearance-gate";

type Filter = "mine" | "all";

type CoachState =
  | { status: "idle" }
  | { status: "building" }
  | { status: "ready"; program: Program; warnings: Reason[] }
  | { status: "failed"; reason: Reason | null };

const REASON_KEY: Record<Exclude<FitReason, "audience">, MessageKey> = {
  goal: "chooser.reason.goal",
  goal_related: "chooser.reason.goal_related",
  days: "chooser.reason.days",
  level: "chooser.reason.level",
  place: "chooser.reason.place",
  minutes: "chooser.reason.minutes",
};

export interface ProgramChooserProps {
  userId: string;
  today: ISODate;
  /** إجابات البداية إن وُجدت؛ بدونها تُعرض كل البرامج وبرنامج المالك أولًا. */
  profile: OnboardingProfile | null;
  onStarted?: (program: Program) => void | Promise<void>;
  /** تأكيد موافقة الطبيب من شاشة المنع. */
  onDoctorCleared?: () => Promise<void>;
  /** معرّف البرنامج النشط حاليًا (لا يُختار افتراضيًا). */
  currentProgramId?: string;
}

/**
 * اختيار البرنامج وتاريخ البداية: المقترحات أولًا، ثم «يناسبني» أو «كل البرامج»،
 * و«ابنِ لي برنامج» من محرك المدرب. يُستخدم في أول تشغيل، آخر أسئلة البداية، وصفحة البرنامج.
 */
export function ProgramChooser({ userId, today, profile, onStarted, onDoctorCleared, currentProgramId }: ProgramChooserProps) {
  const { t, date, locale } = useT();
  const text = useText();
  const toast = useToast();
  const figureSex = useFigureSex();
  const voiceSex = profile?.sex ?? figureSex;
  const reasonText = useReasonText(useUnit());
  const nowYear = Number(today.slice(0, 4));

  const complete = profile !== null && profile.status !== "skipped" && firstMissingRequired(profile) === null;
  const answered = complete ? profile : null;
  const allowed = canStartProgram(profile);
  const clearance = clearanceOf(profile ?? { sex: null, womensHealth: null, doctorCleared: false });

  // كل برنامج بصيغة خطاب المتصفح (امرأة تتصفح برامج الرجال تقرأها بالمؤنث).
  const programs = useMemo(() => getBuiltinPrograms().map((p) => builtinProgramInVoice(p.id, voiceSex) ?? p), [voiceSex]);
  const ranked = useMemo<ProgramFit[] | null>(() => (answered ? rankPrograms(programs, answered, nowYear) : null), [programs, answered, nowYear]);
  const recommended = useMemo(() => (answered ? recommendPrograms(programs, answered, nowYear) : []), [programs, answered, nowYear]);
  const fitById = useMemo(() => new Map((ranked ?? []).map((f) => [f.program.id, f])), [ranked]);

  const [filter, setFilter] = useState<Filter>("mine");
  const mine = useMemo(() => (ranked ? ranked.filter((f) => f.fits).map((f) => f.program) : null), [ranked]);
  const listed = mine && filter === "mine" ? mine : programs;

  const fallbackId = recommended[0]?.program.id ?? listed.find((p) => p.id !== currentProgramId)?.id ?? listed[0]?.id ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const programId = picked !== null && (picked === COACH_PROGRAM_ID || listed.some((p) => p.id === picked)) ? picked : fallbackId;

  const [startedOn, setStartedOn] = useState<ISODate>(today);
  const [busy, setBusy] = useState(false);
  const [optionalChoice, setOptionalChoice] = useState<boolean | null>(null);
  const [showSwaps, setShowSwaps] = useState(false);
  const [coach, setCoach] = useState<CoachState>({ status: "idle" });

  const isCoach = programId === COACH_PROGRAM_ID;
  const pickCoach = () => {
    setPicked(COACH_PROGRAM_ID);
    setShowSwaps(false);
    if (!answered) return;
    // يُبنى عند الطلب: المكتبة الكاملة تُحمَّل هنا فقط.
    setCoach({ status: "building" });
    loadExerciseIndex()
      .then((exercises) => {
        const built = buildCoachProgram(answered, exercises, nowYear);
        setCoach(built.ok ? { status: "ready", program: built.program, warnings: built.warnings } : { status: "failed", reason: built.reason });
      })
      .catch(() => setCoach({ status: "failed", reason: null }));
  };

  const base = isCoach ? null : programs.find((p) => p.id === programId);
  const meta = base ? builtinMeta(base.id) : undefined;
  const defaultOptional = answered?.daysPerWeek == null || !meta || answered.daysPerWeek >= meta.days.max;
  const includeOptional = optionalChoice ?? defaultOptional;

  let selection: { program: Program; swaps: AdaptSwap[] } | null = null;
  if (isCoach) {
    if (coach.status === "ready") selection = { program: coach.program, swaps: [] };
  } else if (base) {
    // بلا إجابات لا تكييف: البرنامج كما هو، فقط بصيغة خطاب المستخدم.
    const p = personalizeProgram(base, answered, { voice: voiceSex, includeOptional });
    selection = { program: p.program, swaps: p.swaps };
  }

  const unusable = selection !== null && selection.program.days.some((d) => d.blocks.length === 0);
  const preview = selection && !unusable ? { now: currentWeek(startedOn, today, selection.program.weeks), plan: weekPlan(selection.program, 1, startedOn) } : null;

  if (!allowed && profile) return <ClearanceGate profile={profile} onConfirm={onDoctorCleared} />;

  const start = async () => {
    if (!selection || unusable || busy) return;
    setBusy(true);
    try {
      await activateProgram(userId, selection.program, startedOn);
      await onStarted?.(selection.program);
    } catch {
      toast.show({ tone: "danger", message: t("firstRun.error") });
      setBusy(false);
    }
  };

  const reasonLine = (fit: ProgramFit): string => {
    const parts = fit.reasons
      .filter((r): r is Exclude<FitReason, "audience"> => r !== "audience")
      .slice(0, 3)
      .map((r) => t(REASON_KEY[r], answered?.goal ? { goal: t(`onb.goal.${answered.goal}`) } : undefined));
    return parts.length > 0 ? parts.join(" · ") : t("chooser.reason.fallback");
  };

  const swapCount = (why: AdaptSwap["why"]) => selection?.swaps.filter((s) => s.why === why && s.to !== null).length ?? 0;
  const removedCount = selection?.swaps.filter((s) => s.to === null).length ?? 0;
  const optionalDay = meta?.optionalDayIds[0] ? base?.days.find((d) => d.id === meta.optionalDayIds[0]) : undefined;
  const untrained = base && meta && meta.untrainedMuscles.length > 0 ? untrainedNote(base.id, voiceSex) : undefined;

  const card = (p: Program, fit: ProgramFit | undefined, isRecommended: boolean) => {
    const selected = p.id === programId;
    const m = builtinMeta(p.id);
    const range = m?.days ?? { min: p.daysPerWeek, max: p.daysPerWeek };
    const minutes = Math.max(...p.days.map((d) => d.estMinutes));
    const misfit = fit && !fit.fits ? fit.misfits[0] : undefined;
    return (
      <li key={p.id}>
        <button
          type="button"
          aria-pressed={selected}
          data-testid={`program-${p.id}`}
          data-recommended={isRecommended || undefined}
          onClick={() => {
            setPicked(p.id);
            setOptionalChoice(null);
            setShowSwaps(false);
          }}
          className={cn(
            "flex w-full items-start gap-3 rounded-2xl border p-4 text-start transition-ui active:scale-[0.99] sm:gap-4 sm:p-5",
            selected ? "border-fg bg-surface shadow-e1" : "border-border bg-surface hover:bg-sunken",
          )}
        >
          <span className={cn("mt-1 flex size-7 shrink-0 items-center justify-center rounded-full border", selected ? "border-fg bg-fg text-bg" : "border-border-strong")} aria-hidden="true">
            {selected && <Check className="size-4" strokeWidth={3} />}
          </span>
          <span className="min-w-0 flex-1">
            {isRecommended && (
              <span className="mb-1.5 flex">
                <Tag tone="accent" icon={<Sparkles />}>
                  {t("chooser.recommended")}
                </Tag>
              </span>
            )}
            <span className="block font-display text-lg font-bold sm:text-xl">{text(p.title)}</span>
            <span className="mt-0.5 block text-muted">{text(p.summary)}</span>
            {isRecommended && fit && <span className="mt-1.5 block text-sm font-medium text-accent-ink" data-testid={`reason-${p.id}`}>{reasonLine(fit)}</span>}
            <span className="mt-2 flex flex-wrap gap-1.5">
              <Tag>{p.source === "owner" ? t("chooser.owner") : p.audience === "female" ? t("chooser.audience.female") : p.audience === "male" ? t("chooser.audience.male") : t("chooser.owner")}</Tag>
              <Tag>{t(`level.${p.level}`)}</Tag>
              <Tag>{t(p.place === "gym" ? "chooser.place.gym" : "chooser.place.home")}</Tag>
            </span>
            <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span>{range.min === range.max ? t("chooser.days", { n: range.max }) : t("chooser.days.range", { min: range.min, max: range.max })}</span>
              <span>{t("chooser.weeks", { n: p.weeks })}</span>
              <span>{t("chooser.minutes", { n: minutes })}</span>
            </span>
            {misfit && (
              <span className="mt-2 flex items-center gap-1.5 text-sm text-muted">
                <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                {t(misfit === "audience" ? (p.audience === "female" ? "chooser.misfit.audience.female" : "chooser.misfit.audience.male") : `chooser.misfit.${misfit}`)}
              </span>
            )}
          </span>
        </button>
      </li>
    );
  };

  const recommendedIds = new Set(recommended.map((f) => f.program.id));
  const rest = listed.filter((p) => !recommendedIds.has(p.id));

  return (
    <div data-testid="program-chooser">
      {profile && profile.status === "draft" && !complete && (
        <Surface tone="accent" padding="md" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 font-medium">{t("chooser.resume")}</p>
          <Link href="/onboarding" className="inline-flex min-h-touch items-center rounded-lg px-3 font-display font-bold underline underline-offset-4">
            {t("chooser.resume.action")}
          </Link>
        </Surface>
      )}

      {answered && isMinor(answered, nowYear) && (
        <Surface tone="accent" padding="md" className="mb-4" data-testid="minor-note">
          <h2 className="font-display font-bold">{t("onb.minor.title")}</h2>
          <p className="mt-1">{t("onb.minor.body")}</p>
        </Surface>
      )}

      {profile && clearance.requiresDoctorClearance && (
        <Surface tone="accent" padding="md" className="mb-4" data-testid="cleared-note">
          <p>{reasonText(clearance.reason)}</p>
        </Surface>
      )}

      {recommended.length > 0 && (
        <ul className="mb-4 flex flex-col gap-3" aria-label={t("chooser.recommended")} data-testid="recommended">
          {recommended.map((f) => card(f.program, f, true))}
        </ul>
      )}

      {mine && (
        <SegmentedControl<Filter>
          label={t("chooser.filter")}
          value={filter}
          onChange={setFilter}
          className="mb-3"
          options={[
            { value: "mine", label: t("chooser.filter.mine") },
            { value: "all", label: t("chooser.filter.all") },
          ]}
        />
      )}

      {mine && filter === "mine" && mine.length === 0 && <p className="mb-3 text-muted" data-testid="no-fit">{t("chooser.none")}</p>}

      <ul className="flex flex-col gap-3" aria-label={t("firstRun.programs")} data-testid="program-list">
        {rest.map((p) => card(p, fitById.get(p.id), false))}
        <li>
          {answered ? (
            <button
              type="button"
              aria-pressed={isCoach}
              data-testid="program-coach"
              onClick={pickCoach}
              className={cn(
                "flex w-full items-start gap-3 rounded-2xl border border-dashed p-4 text-start transition-ui active:scale-[0.99] sm:gap-4 sm:p-5",
                isCoach ? "border-fg bg-surface shadow-e1" : "border-border-strong bg-surface hover:bg-sunken",
              )}
            >
              <span className={cn("mt-1 flex size-7 shrink-0 items-center justify-center rounded-full border", isCoach ? "border-fg bg-fg text-bg" : "border-border-strong")} aria-hidden="true">
                {isCoach ? <Check className="size-4" strokeWidth={3} /> : <Wand2 className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="mb-1.5 flex">
                  <Tag tone="info">{t("chooser.coach.tag")}</Tag>
                </span>
                <span className="block font-display text-lg font-bold sm:text-xl">{t("chooser.coach.title")}</span>
                <span className="mt-0.5 block text-muted">{t("chooser.coach.body")}</span>
              </span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-border-strong p-4 sm:p-5" data-testid="coach-needs-answers">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border-strong" aria-hidden="true">
                <Wand2 className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold">{t("chooser.coach.title")}</span>
                <span className="mt-0.5 block text-muted">{t("chooser.coach.needAnswers")}</span>
              </span>
              <Link href="/onboarding" data-testid="go-onboarding" className="inline-flex min-h-touch items-center rounded-lg border border-border-strong px-4 font-display font-bold hover:bg-sunken">
                {t("chooser.answer")}
              </Link>
            </div>
          )}
        </li>
      </ul>

      <p className="mt-3 text-sm text-muted">{t("chooser.notReviewed")}</p>

      <Surface as="section" tone="flat" padding="md" className="mt-4 rounded-2xl" aria-labelledby="start-when">
        {isCoach && coach.status === "building" && <p role="status" className="text-muted">{t("chooser.coach.building")}</p>}
        {isCoach && coach.status === "failed" && (
          <p role="alert" className="font-medium text-danger" data-testid="coach-failed">
            {coach.reason ? reasonText(coach.reason) : t("chooser.coach.failed")}
          </p>
        )}

        {selection && (
          <div className="mb-4 border-b border-border pb-4" data-testid="selected-program">
            <p className="text-sm font-medium text-muted">{t("chooser.selected")}</p>
            <p className="font-display text-xl font-bold">{text(selection.program.title)}</p>

            {isCoach && coach.status === "ready" && (
              <div className="mt-2" data-testid="coach-reasons">
                <p className="text-sm text-muted">{t("chooser.coach.note")}</p>
                {coach.warnings.length > 0 && (
                  <>
                    <h3 className="mt-3 text-sm font-bold">{t("chooser.coach.reasons")}</h3>
                    <ul className="mt-1 list-disc ps-5 text-sm">
                      {coach.warnings.map((w, i) => (
                        <li key={`${w.key}-${i}`}>{reasonText(w)}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {selection.swaps.length > 0 && (
              <div className="mt-3 rounded-xl bg-sunken p-3" data-testid="swaps">
                <h3 className="text-sm font-bold">{t("chooser.swaps.title")}</h3>
                <ul className="mt-1 text-sm">
                  {swapCount("injury") > 0 && <li>{t("chooser.swaps.injury", { n: swapCount("injury") })}</li>}
                  {swapCount("equipment") > 0 && <li>{t("chooser.swaps.equipment", { n: swapCount("equipment") })}</li>}
                  {removedCount > 0 && <li>{t("chooser.swaps.removed", { n: removedCount })}</li>}
                </ul>
                <p className="mt-1 text-sm text-muted">{t("chooser.swaps.note")}</p>
                <button type="button" aria-expanded={showSwaps} onClick={() => setShowSwaps((v) => !v)} className="mt-1 inline-flex min-h-touch items-center font-medium underline underline-offset-4">
                  {t("chooser.swaps.show")}
                </button>
                {showSwaps && (
                  <ul className="mt-1 flex flex-col gap-1 text-sm" data-testid="swap-list">
                    {selection.swaps.map((s) => (
                      <li key={`${s.dayId}-${s.itemId}`}>{s.to ? t("chooser.swaps.to", { from: text(s.from), to: text(s.to) }) : t("chooser.swaps.dropped", { from: text(s.from) })}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {optionalDay && (
              <Toggle
                className="mt-3"
                label={t("chooser.optional", { day: text(optionalDay.name) })}
                hint={t("chooser.optional.hint")}
                checked={includeOptional}
                onChange={setOptionalChoice}
              />
            )}

            {untrained && (
              <div className="mt-3 text-sm" data-testid="untrained">
                <h3 className="font-bold">{t("chooser.untrained")}</h3>
                <p className="mt-0.5 text-muted">
                  {meta?.untrainedMuscles.map((m) => MUSCLE_NAMES[m][locale]).join(locale === "ar" ? "، " : ", ")}
                </p>
                <p className="mt-1 text-muted">{text(untrained)}</p>
              </div>
            )}

            {unusable && (
              <p role="alert" className="mt-3 font-medium text-danger">
                {t("chooser.unusable")}
              </p>
            )}
          </div>
        )}

        <h2 id="start-when" className="text-lg font-bold">
          {t("firstRun.when")}
        </h2>
        <div className="mt-3">
          <StartDatePicker today={today} value={startedOn} onChange={setStartedOn} />
        </div>

        {preview && (
          <div className="mt-4">
            <h3 className="text-sm font-medium text-muted">{t("firstRun.preview")}</h3>
            <ol className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2" data-testid="week-preview">
              {preview.plan.days.map((d) => (
                <li key={d.date} className="flex items-baseline justify-between gap-3 border-b border-border py-1.5">
                  <span className="text-muted">
                    {date(dateForDisplay(d.date), { weekday: "long", timeZone: "UTC" })} <Num value={dateForDisplay(d.date).getUTCDate()} className="text-sm" />
                  </span>
                  <span className={d.day ? "font-medium" : "text-muted"}>{d.day ? text(d.day.shortName ?? d.day.name) : t("today.day.rest")}</span>
                </li>
              ))}
            </ol>
            {preview.now.status === "active" && preview.now.week > 1 && <p className="mt-2 text-sm text-muted">{t("firstRun.resumeWeek", { week: preview.now.week })}</p>}
          </div>
        )}
      </Surface>

      <div className="mt-5 sm:max-w-md">
        <Button size="xl" fullWidth loading={busy} iconStart={<CalendarCheck />} onClick={start} disabled={!selection || unusable} data-testid="start-program">
          {busy ? t("action.saving") : t("firstRun.start")}
        </Button>
      </div>
    </div>
  );
}
