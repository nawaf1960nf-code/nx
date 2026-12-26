"use client";

import { ArrowLeft, ArrowRight, Building2, Dumbbell, House } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button, IconButton, Input, LogoMark, SegmentedControl, Skeleton, SkeletonGroup, useToast } from "@/components/ui";
import { Reveal, TickRing } from "@/components/ui/motion";
import type { ISODate, Joint, Sex, Unit } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import {
  DAYS_OPTIONS,
  emptyProfile,
  EXPERIENCE_OPTIONS,
  HOME_EXTRAS,
  INJURY_JOINTS,
  LIMITS,
  MINUTES_OPTIONS,
  nextStep,
  ONBOARDING_GOALS,
  PLACE_OPTIONS,
  prevStep,
  REQUIRED_STEPS,
  resumeStep,
  stepsFor,
  validateAge,
  validateHeightCm,
  validateWeightG,
  WOMENS_HEALTH_OPTIONS,
  type HomeExtra,
  type OnboardingProfile,
  type StepId,
} from "@/lib/onboarding";
import { markOnboardingSkipped, saveBodyWeight, saveProfile, useOnboardingProfile } from "@/lib/onboarding/store";
import { useSettings } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { fromGrams, parseDecimal, toGrams } from "@/lib/units";
import { useActiveProgram, useToday } from "@/lib/workout/program-state";
import { ChoiceList } from "./choice-list";
import { ProgramChooser } from "./program-chooser";
import { SexCards } from "./sex-cards";

const PLACE_ICON = { gym: <Building2 />, home_dumbbell: <Dumbbell />, home_bodyweight: <House /> } as const;

function OnboardingSkeleton() {
  return (
    <SkeletonGroup className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-6">
      <Skeleton className="h-2 w-full rounded-full" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-[4.5rem] w-full rounded-2xl" />
      <Skeleton className="h-[4.5rem] w-full rounded-2xl" />
      <Skeleton className="h-[4.5rem] w-full rounded-2xl" />
    </SkeletonGroup>
  );
}

/** أسئلة البداية: سؤال واحد في الشاشة، تُحفظ كل إجابة فورًا فيكمل المستخدم من حيث توقف. */
export function OnboardingScreen() {
  const settings = useSettings();
  const stored = useOnboardingProfile();
  const today = useToday();
  if (settings === undefined || stored === undefined || today === null) return <OnboardingSkeleton />;
  return <Flow initial={stored} initialUnit={settings.unit} today={today} />;
}

function Flow({ initial, initialUnit, today }: { initial: OnboardingProfile | null; initialUnit: Unit; today: ISODate }) {
  const { t, voice, setVoice, dir, num } = useT();
  const toast = useToast();
  const router = useRouter();
  const userId = useUserId();
  const active = useActiveProgram(userId);
  const nowYear = Number(today.slice(0, 4));

  // اللقطة الأولى فقط: بعدها الحالة المحلية هي المرجع والحفظ يلحقها.
  const [profile, setProfile] = useState<OnboardingProfile>(() => initial ?? emptyProfile());
  const [step, setStep] = useState<StepId>(() => (initial && initial.status === "draft" ? resumeStep(initial) : "sex"));
  const [unit, setUnit] = useState<Unit>(initialUnit);
  const [busy, setBusy] = useState(false);
  const [field, setField] = useState<{ step: StepId; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const steps = stepsFor(profile);
  const index = Math.max(0, steps.indexOf(step));
  const questions = steps.length - 1; // شاشة النتيجة ليست سؤالًا
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  const Forward = dir === "rtl" ? ArrowLeft : ArrowRight;
  const optional = !REQUIRED_STEPS.includes(step);
  // اتجاه دخول السؤال: التالي من نهاية السطر والرجوع من بدايته.
  const [seen, setSeen] = useState({ index, dir: 0 });
  if (seen.index !== index) setSeen({ index, dir: index > seen.index ? 1 : -1 });

  const persist = async (next: OnboardingProfile, opts: Parameters<typeof saveProfile>[2] = {}): Promise<boolean> => {
    setBusy(true);
    try {
      await saveProfile(userId, next, opts);
      return true;
    } catch {
      toast.show({ tone: "danger", message: t("onb.saveFailed") });
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** يحفظ الإجابة وينتقل للشاشة التالية. */
  const answer = async (patch: Partial<OnboardingProfile>, opts: Parameters<typeof saveProfile>[2] = {}) => {
    if (busy) return;
    const merged = { ...profile, ...patch };
    const to = nextStep(merged, step);
    const next: OnboardingProfile = { ...merged, step: to };
    if (!(await persist(next, opts))) return;
    setProfile(next);
    setField(null);
    setError(null);
    setStep(to);
  };

  const goBack = () => {
    const to = prevStep(profile, step);
    if (!to) return;
    setField(null);
    setError(null);
    setStep(to);
  };

  const leave = async (status: OnboardingProfile["status"]) => {
    const next: OnboardingProfile = { ...profile, status, step, completedAt: status === "done" ? new Date().toISOString() : profile.completedAt };
    if (!(await persist(next))) return;
    if (status === "skipped") markOnboardingSkipped();
    exit(next);
  };

  /** الخروج لشاشة اليوم. الصفحة قد تبقى محفوظة في الخلفية: نرجعها لأول سؤال حتى تبدأ الإعادة القادمة من أولها. */
  const exit = (saved: OnboardingProfile) => {
    setProfile(saved);
    setField(null);
    setError(null);
    setStep("sex");
    router.replace("/");
  };

  const pickSex = (sex: Sex) => {
    // الواجهة العربية تأخذ صيغة الخطاب من الجنس فورًا؛ من اختار الإنجليزية يبقى عليها.
    const nextVoice = voice === "en" ? undefined : sex === "female" ? "ar-f" : "ar-m";
    if (nextVoice) setVoice(nextVoice);
    const healthReset = sex === "male" ? { womensHealth: null, doctorCleared: false } : {};
    void answer({ sex, ...healthReset }, nextVoice ? { voice: nextVoice } : {});
  };

  const toggleLanguage = () => {
    const next = voice === "en" ? (profile.sex === "female" ? "ar-f" : "ar-m") : "en";
    setVoice(next);
    void persist(profile, { voice: next });
  };

  const textOf = (id: StepId, fallback: string): string => (field?.step === id ? field.text : fallback);

  const submitNumber = (id: "age" | "height" | "weight") => {
    const raw = textOf(id, defaultText(id)).trim();
    if (raw === "") return void answer({});
    const value = parseDecimal(raw);
    if (id === "age") {
      const r = validateAge(value, nowYear);
      if (!r.ok) return setError(t("onb.age.error", { min: LIMITS.age.min, max: LIMITS.age.max }));
      return void answer({ birthYear: r.value });
    }
    if (id === "height") {
      const r = validateHeightCm(value);
      if (!r.ok) return setError(t("onb.height.error", { min: LIMITS.heightCm.min, max: LIMITS.heightCm.max }));
      return void answer({ heightCm: r.value });
    }
    const r = validateWeightG(value === null ? null : toGrams(value, unit));
    if (!r.ok) {
      const bound = (kg: number) => Math.round(fromGrams(kg * 1000, unit));
      return setError(t("onb.weight.error", { min: bound(LIMITS.weightKg.min), max: bound(LIMITS.weightKg.max), unit: t(unit === "kg" ? "onb.weight.kg" : "onb.weight.lb") }));
    }
    void saveBodyWeight(userId, r.value, today).catch(() => undefined);
    void answer({ weightG: r.value }, { unit });
  };

  function defaultText(id: "age" | "height" | "weight"): string {
    if (id === "age") return profile.birthYear === null ? "" : String(nowYear - profile.birthYear);
    if (id === "height") return profile.heightCm === null ? "" : String(profile.heightCm);
    return profile.weightG === null ? "" : String(Math.round(fromGrams(profile.weightG, unit) * 10) / 10);
  }

  const numberField = (id: "age" | "height" | "weight", labelKey: MessageKey, unitLabel: string) => (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submitNumber(id);
      }}
      className="flex flex-col gap-4"
    >
      <Input
        label={t(labelKey)}
        inputMode="decimal"
        autoComplete="off"
        dir="ltr"
        data-testid={`field-${id}`}
        value={textOf(id, defaultText(id))}
        onChange={(event) => {
          setField({ step: id, text: event.target.value });
          setError(null);
        }}
        error={error ?? undefined}
        trailing={<span className="pe-3 text-muted">{unitLabel}</span>}
        className="[&_input]:font-display [&_input]:text-2xl [&_input]:font-bold [&_input]:tabular-nums"
      />
      {id === "weight" && (
        <SegmentedControl<Unit>
          label={t("onb.weight.unit")}
          value={unit}
          onChange={(next) => {
            setUnit(next);
            setError(null);
          }}
          options={[
            { value: "kg", label: t("onb.weight.kg") },
            { value: "lb", label: t("onb.weight.lb") },
          ]}
        />
      )}
      <Button type="submit" size="xl" fullWidth iconEnd={<Forward />} loading={busy} data-testid="next">
        {t("onb.next")}
      </Button>
    </form>
  );

  const question = (key: MessageKey, why?: MessageKey) => (
    <header className="mb-5">
      <h1 ref={headingRef} tabIndex={-1} className="pb-[0.12em] font-display text-3xl font-extrabold outline-none" data-testid="question">
        {t(key)}
      </h1>
      {why && <p className="mt-1.5 text-muted">{t(why)}</p>}
    </header>
  );

  const injuries = profile.injuries ?? [];
  const toggleInjury = (joint: Joint) => setProfile((p) => ({ ...p, injuries: (p.injuries ?? []).includes(joint) ? (p.injuries ?? []).filter((j) => j !== joint) : [...(p.injuries ?? []), joint] }));
  const toggleExtra = (extra: HomeExtra) => setProfile((p) => ({ ...p, homeExtras: p.homeExtras.includes(extra) ? p.homeExtras.filter((e) => e !== extra) : [...p.homeExtras, extra] }));

  const nextButton = (onClick: () => void) => (
    <Button size="xl" fullWidth iconEnd={<Forward />} loading={busy} onClick={onClick} className="mt-5" data-testid="next">
      {t("onb.next")}
    </Button>
  );

  let body: React.ReactNode;
  switch (step) {
    case "sex":
      body = (
        <>
          {question("onb.sex.q", "onb.sex.why")}
          <SexCards value={profile.sex} onPick={pickSex} disabled={busy} />
          <p className="mt-4 text-sm text-muted">{t("onb.private")}</p>
        </>
      );
      break;
    case "name":
      body = (
        <>
          {question("onb.name.q", "onb.name.why")}
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void answer({ name: textOf("name", profile.name).trim().slice(0, LIMITS.nameLength) });
            }}
            className="flex flex-col gap-4"
          >
            <Input
              label={t("onb.name.label")}
              autoComplete="given-name"
              maxLength={LIMITS.nameLength}
              data-testid="field-name"
              value={textOf("name", profile.name)}
              onChange={(event) => setField({ step: "name", text: event.target.value })}
            />
            <Button type="submit" size="xl" fullWidth iconEnd={<Forward />} loading={busy} data-testid="next">
              {t("onb.next")}
            </Button>
          </form>
        </>
      );
      break;
    case "age":
      body = (
        <>
          {question("onb.age.q", "onb.age.why")}
          {numberField("age", "onb.age.label", t("onb.age.unit"))}
        </>
      );
      break;
    case "height":
      body = (
        <>
          {question("onb.height.q", "onb.height.why")}
          {numberField("height", "onb.height.label", t("onb.height.unit"))}
        </>
      );
      break;
    case "weight":
      body = (
        <>
          {question("onb.weight.q", "onb.weight.why")}
          {numberField("weight", "onb.weight.label", t(unit === "kg" ? "onb.weight.kg" : "onb.weight.lb"))}
        </>
      );
      break;
    case "goal":
      body = (
        <>
          {question("onb.goal.q")}
          <ChoiceList
            label={t("onb.goal.q")}
            testId="goal"
            disabled={busy}
            selected={profile.goal ? [profile.goal] : []}
            onPick={(goal) => void answer({ goal })}
            options={ONBOARDING_GOALS.map((goal) => ({ value: goal, label: t(`onb.goal.${goal}`), description: t(`onb.goal.${goal}.d`) }))}
          />
        </>
      );
      break;
    case "experience":
      body = (
        <>
          {question("onb.experience.q")}
          <ChoiceList
            label={t("onb.experience.q")}
            testId="experience"
            disabled={busy}
            selected={profile.experience ? [profile.experience] : []}
            onPick={(experience) => void answer({ experience })}
            options={EXPERIENCE_OPTIONS.map((x) => ({ value: x, label: t(`onb.experience.${x}`), description: t(`onb.experience.${x}.d`) }))}
          />
        </>
      );
      break;
    case "days":
      body = (
        <>
          {question("onb.days.q", "onb.days.why")}
          <ChoiceList
            label={t("onb.days.q")}
            testId="days"
            disabled={busy}
            selected={profile.daysPerWeek ? [profile.daysPerWeek] : []}
            onPick={(daysPerWeek) => void answer({ daysPerWeek })}
            options={DAYS_OPTIONS.map((n) => ({ value: n, label: n === 2 ? t("onb.days.option.2") : t("onb.days.option", { n: num(n) }) }))}
          />
        </>
      );
      break;
    case "minutes":
      body = (
        <>
          {question("onb.minutes.q", "onb.minutes.why")}
          <ChoiceList
            label={t("onb.minutes.q")}
            testId="minutes"
            disabled={busy}
            selected={profile.sessionMinutes ? [profile.sessionMinutes] : []}
            onPick={(sessionMinutes) => void answer({ sessionMinutes })}
            options={MINUTES_OPTIONS.map((n) => ({ value: n, label: t("onb.minutes.option", { n: num(n) }) }))}
          />
        </>
      );
      break;
    case "place":
      body = (
        <>
          {question("onb.place.q")}
          <ChoiceList
            label={t("onb.place.q")}
            testId="place"
            disabled={busy}
            selected={profile.place ? [profile.place] : []}
            onPick={(place) => void answer({ place, ...(place === "home_dumbbell" ? {} : { homeExtras: [] }) })}
            options={PLACE_OPTIONS.map((place) => ({ value: place, label: t(`onb.place.${place}`), description: t(`onb.place.${place}.d`), icon: PLACE_ICON[place] }))}
          />
        </>
      );
      break;
    case "equipment":
      body = (
        <>
          {question("onb.equipment.q", "onb.equipment.why")}
          <ChoiceList
            label={t("onb.equipment.q")}
            testId="equipment"
            selected={profile.homeExtras}
            onPick={toggleExtra}
            options={HOME_EXTRAS.map((extra) => ({ value: extra, label: t(`equipment.${extra}`) }))}
          />
          {nextButton(() => void answer({ homeExtras: profile.homeExtras }))}
        </>
      );
      break;
    case "injuries":
      body = (
        <>
          {question("onb.injuries.q", "onb.injuries.why")}
          <ChoiceList
            label={t("onb.injuries.q")}
            testId="injury"
            columns={2}
            selected={injuries}
            onPick={toggleInjury}
            options={INJURY_JOINTS.map((joint) => ({ value: joint, label: t(`onb.joint.${joint}`) }))}
          />
          <div className="mt-2.5">
            <ChoiceList
              label={t("onb.injuries.q")}
              testId="injury"
              selected={profile.injuries !== null && injuries.length === 0 ? ["none"] : []}
              onPick={() => void answer({ injuries: [] })}
              options={[{ value: "none", label: t("onb.injuries.none") }]}
            />
          </div>
          {injuries.length > 0 && nextButton(() => void answer({ injuries }))}
        </>
      );
      break;
    case "health":
      body = (
        <>
          {question("onb.health.q", "onb.health.why")}
          <ChoiceList
            label={t("onb.health.q")}
            testId="health"
            disabled={busy}
            selected={profile.womensHealth ? [profile.womensHealth] : []}
            onPick={(womensHealth) =>
              void answer({ womensHealth, doctorCleared: womensHealth === profile.womensHealth ? profile.doctorCleared : false })
            }
            options={WOMENS_HEALTH_OPTIONS.map((x) => ({ value: x, label: t(`onb.health.${x}`) }))}
          />
        </>
      );
      break;
    case "result":
      body = (
        <>
          <header className="mb-5">
            <h1 ref={headingRef} tabIndex={-1} className="pb-[0.12em] font-display text-3xl font-extrabold outline-none" data-testid="result-title">
              {profile.name ? t("onb.result.title.named", { name: profile.name }) : t("onb.result.title")}
            </h1>
            <p className="mt-1.5 text-muted">{t("onb.result.body")}</p>
          </header>
          <ProgramChooser
            userId={userId}
            today={today}
            profile={profile}
            currentProgramId={active?.program.id}
            onDoctorCleared={async () => {
              const next = { ...profile, doctorCleared: true };
              await saveProfile(userId, next);
              setProfile(next);
            }}
            onStarted={async () => {
              const done: OnboardingProfile = { ...profile, status: "done", step: "result", completedAt: new Date().toISOString() };
              await saveProfile(userId, done);
              exit(done);
            }}
          />
          <div className="mt-3 flex flex-col gap-1 sm:max-w-md">
            <Button variant="ghost" size="lg" fullWidth loading={busy} onClick={() => void leave("done")} data-testid="finish-later">
              {active ? t("onb.result.keep") : t("onb.result.finishLater")}
            </Button>
            {active && <p className="text-center text-sm text-muted">{t("onb.result.keep.hint")}</p>}
          </div>
        </>
      );
      break;
  }

  const isResult = step === "result";
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]" data-testid="onboarding" data-step={step}>
      <div className="mb-5 flex min-h-touch items-center gap-2">
        {index > 0 && <IconButton label={t("onb.back")} icon={<Back />} onClick={goBack} data-testid="back" />}
        <div className="min-w-0 flex-1">
          {!isResult && (
            <>
              <div
                role="progressbar"
                aria-label={t("onb.title")}
                aria-valuemin={1}
                aria-valuemax={questions}
                aria-valuenow={index + 1}
                aria-valuetext={t("onb.progress", { n: index + 1, total: questions })}
                className="h-1.5 overflow-hidden rounded-full bg-sunken"
              >
                <div className="h-full rounded-full bg-accent transition-[inline-size] duration-(--dur-slow) ease-spring" style={{ inlineSize: `${((index + 1) / questions) * 100}%` }} />
              </div>
              <p className="mt-1.5 text-center text-sm text-muted" data-testid="progress">
                {t("onb.progress", { n: index + 1, total: questions })}
              </p>
            </>
          )}
        </div>
        {step === "sex" && (
          <button type="button" onClick={toggleLanguage} lang={voice === "en" ? "ar" : "en"} data-testid="language" className="inline-flex min-h-touch shrink-0 items-center rounded-lg px-3 font-display font-bold hover:bg-sunken">
            {t("onb.language")}
          </button>
        )}
      </div>

      <main id="main" className="flex-1">
        {step === "sex" && (
          // الشاشة الأولى: الشعار داخل قرص بتدريجاته يدور لمكانه مرة واحدة.
          <div className="mb-6 flex justify-center" aria-hidden="true">
            <span className="relative flex size-28 items-center justify-center">
              <Reveal as="span" kind="spin" className="absolute inset-0">
                <TickRing value={1} thickness={6} />
              </Reveal>
              <Reveal as="span" kind="stamp" delay={260}>
                <LogoMark size={3.5} />
              </Reveal>
            </span>
          </div>
        )}
        <div key={step} style={seen.dir !== 0 ? ({ animation: "vt-in var(--dur-slow) var(--ease-standard) backwards", "--vt-from": seen.dir > 0 ? "2rem" : "-2rem" } as CSSProperties) : undefined}>
          {body}
        </div>
      </main>

      {!isResult && (
        <div className="mt-6 flex flex-col items-center gap-1">
          {optional && (
            <Button variant="ghost" size="lg" onClick={() => void answer({})} disabled={busy} data-testid="skip-question">
              {t("onb.skipQuestion")}
            </Button>
          )}
          <button
            type="button"
            onClick={() => (profile.status === "done" ? exit(profile) : void leave("skipped"))}
            data-testid="skip-all"
            className="inline-flex min-h-touch items-center rounded-lg px-3 text-sm text-muted underline underline-offset-4 hover:text-fg"
          >
            {profile.status === "done" ? t("action.close") : t("onb.skipAll")}
          </button>
        </div>
      )}
    </div>
  );
}
