"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { Button, SegmentedControl, Surface } from "@/components/ui";
import { Ltr, Num, useT } from "@/lib/i18n/react";
import { DEMO_TODAY, DEMO_TOTAL_SETS } from "../_demo/data";
import { BodyFigure } from "../_components/body-figure";
import { LabShell } from "../_components/lab-shell";
import {
  LEVELS,
  READINESS_QUESTIONS,
  WeekStrip,
  answeredCount,
  levelKey,
  useDemoMuscles,
  type Level,
  type ReadinessDraft,
} from "../_components/today-parts";

function ReadinessForm() {
  const { t } = useT();
  const [draft, setDraft] = useState<ReadinessDraft>({});
  return (
    <Surface as="section" tone="flat" padding="md" aria-labelledby="readiness-c">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="readiness-c" className="text-lg font-bold">
          {t("readiness.title")}
        </h2>
        <p className="text-sm text-muted" role="status">
          {t("readiness.progress", { n: answeredCount(draft) })}
        </p>
      </div>
      <div className="mt-3 flex flex-col gap-3">
        {READINESS_QUESTIONS.map((question) => (
          <div key={question.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="w-26 shrink-0 text-sm font-medium" aria-hidden="true">
              {t(question.label)}
            </p>
            <SegmentedControl<Level>
              className="min-w-0 flex-1 basis-44"
              label={t(question.label)}
              value={draft[question.key] ?? null}
              onChange={(level) => setDraft((current) => ({ ...current, [question.key]: level }))}
              options={LEVELS.map((level) => ({ value: level, label: t(levelKey(question.key, level)) }))}
            />
          </div>
        ))}
      </div>
    </Surface>
  );
}

function Plan() {
  const { t, tn, pick, locale } = useT();
  return (
    <section aria-labelledby="plan-c">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="plan-c" className="text-lg font-bold">
          {t("today.plan")}
        </h2>
        <p className="text-sm text-muted">
          {tn("count.exercises", DEMO_TODAY.exercises.length)}
          <span className="mx-2 inline-block h-3 w-px bg-border-strong align-middle" aria-hidden="true" />
          {tn("count.sets", DEMO_TOTAL_SETS)}
        </p>
      </div>
      {/* قائمة مرقمة لأن ترتيب التمارين تسلسل فعلي. */}
      <ol className="mt-2 divide-y divide-border border-y border-border">
        {DEMO_TODAY.exercises.map((exercise, index) => (
          <li key={exercise.id} className="flex flex-wrap items-center gap-x-3 py-2.5">
            <Num value={index + 1} className="w-6 shrink-0 text-center font-display text-lg font-bold text-subtle" />
            <div className="min-w-32 flex-1">
              <p className="truncate font-medium">{pick(exercise.name)}</p>
              <p className="truncate text-sm text-muted">
                {locale === "ar" ? <Ltr>{exercise.name.en}</Ltr> : t("today.plan.rest", { sec: exercise.restSec })}
              </p>
            </div>
            <p className="ms-auto shrink-0 text-end">
              <bdi data-num="" dir="ltr" className="font-display text-lg font-bold">
                {exercise.sets} × {exercise.repsMin}–{exercise.repsMax}
              </bdi>
              {locale === "ar" && <span className="block text-xs text-muted">{t("today.plan.rest", { sec: exercise.restSec })}</span>}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function HomeC() {
  const { t, tn, pick } = useT();
  const { alt } = useDemoMuscles();

  return (
    <LabShell sync="problem">
      <WeekStrip />
      <div className="mt-4 flex flex-col gap-5 lg:mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-10 lg:gap-y-6">
        <div className="flex items-center gap-4 lg:col-start-1">
          <div className="h-24 shrink-0 rounded-lg bg-sunken px-2 py-2 lg:h-36">
            <BodyFigure view="front" primary={DEMO_TODAY.primary} secondary={DEMO_TODAY.secondary} label={alt} />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-muted">
              {t("today.week", { week: DEMO_TODAY.week, total: DEMO_TODAY.totalWeeks })}
              <span className="mx-2 inline-block h-3 w-px bg-border-strong align-middle" aria-hidden="true" />
              {t("today.phase", { name: pick(DEMO_TODAY.phase) })}
            </p>
            <h1 className="text-3xl font-black lg:text-5xl">{pick(DEMO_TODAY.name)}</h1>
            <p className="font-medium lg:text-lg">{pick(DEMO_TODAY.focus)}</p>
            <p className="text-sm text-muted">{tn("count.minutes", DEMO_TODAY.estMinutes)}</p>
          </div>
        </div>
        {/* الجوال: الجاهزية قبل الخطة. الكمبيوتر: عمود جانبي مع زر البداية. */}
        <div className="flex flex-col gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="hidden lg:block">
            <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />}>
              {t("today.start")}
            </Button>
          </div>
          <ReadinessForm />
        </div>
        <div className="lg:col-start-1">
          <Plan />
        </div>
      </div>

      <div className="h-24 lg:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-nav z-30 bg-linear-to-t from-bg from-70% to-transparent px-4 pt-6 pb-3 lg:hidden">
        <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />} className="mx-auto max-w-xl">
          {t("today.start")}
        </Button>
      </div>
    </LabShell>
  );
}
