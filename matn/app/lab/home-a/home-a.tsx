"use client";

import { Check, Pencil, Play } from "lucide-react";
import { useState } from "react";
import { Button, Surface, cn } from "@/components/ui";
import { Num, useT } from "@/lib/i18n/react";
import { DEMO_TODAY } from "../_demo/data";
import { BodyFigure } from "../_components/body-figure";
import { LabShell } from "../_components/lab-shell";
import {
  LEVELS,
  MuscleTags,
  READINESS_QUESTIONS,
  Stats,
  WeekLine,
  answeredCount,
  levelKey,
  useDemoMuscles,
  type ReadinessDraft,
} from "../_components/today-parts";

/** الجاهزية سؤالًا واحدًا في كل مرة: ثلاثة أزرار كبيرة، والجواب ينقل للسؤال التالي. */
function ReadinessStepper() {
  const { t } = useT();
  const [draft, setDraft] = useState<ReadinessDraft>({});
  const [step, setStep] = useState(0);
  const done = step >= READINESS_QUESTIONS.length;

  if (done) {
    return (
      <Surface tone="flat" padding="sm" className="flex items-center gap-3 ps-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success" aria-hidden="true">
          <Check className="size-5" strokeWidth={3} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{t("readiness.done")}</p>
          <p className="truncate text-sm text-muted">
            {READINESS_QUESTIONS.map((q) => t(levelKey(q.key, draft[q.key] ?? 2))).join("، ")}
          </p>
        </div>
        <Button variant="ghost" iconStart={<Pencil />} onClick={() => setStep(0)}>
          {t("readiness.edit")}
        </Button>
      </Surface>
    );
  }

  const question = READINESS_QUESTIONS[step];
  return (
    <Surface tone="flat" padding="md" as="section" aria-labelledby="readiness-a">
      <div className="flex items-center justify-between gap-3">
        <h2 id="readiness-a" className="flex items-center gap-2 text-lg font-bold">
          <span className="size-5 text-muted [&>svg]:size-full" aria-hidden="true">
            {question.icon}
          </span>
          {t(question.label)}
        </h2>
        <p className="flex shrink-0 items-center gap-2 text-sm text-muted">
          <span className="sr-only">{t("readiness.step", { n: step + 1 })}</span>
          <span className="flex gap-1" aria-hidden="true">
            {READINESS_QUESTIONS.map((q, index) => (
              <span key={q.key} className={cn("h-1.5 w-5 rounded-full", index <= step ? "bg-fg" : "bg-border")} />
            ))}
          </span>
        </p>
      </div>
      <div role="group" aria-labelledby="readiness-a" className="mt-3 grid grid-cols-3 gap-2">
        {LEVELS.map((level) => (
          <Button
            key={level}
            variant="secondary"
            size="lg"
            className="px-2"
            onClick={() => {
              setDraft({ ...draft, [question.key]: level });
              setStep(step + 1);
            }}
          >
            {t(levelKey(question.key, level))}
          </Button>
        ))}
      </div>
      <p className="sr-only" role="status">
        {t("readiness.progress", { n: answeredCount(draft) })}
      </p>
    </Surface>
  );
}

export function HomeA() {
  const { t, pick } = useT();
  const { alt } = useDemoMuscles();

  return (
    <LabShell sync="local">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-10">
        <div>
          <WeekLine />
          <div className="mt-4 flex items-stretch justify-between gap-4 lg:mt-8">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-muted">{t("today.workout")}</p>
              <h1 className="mt-1 pb-[0.18em] text-6xl font-black lg:text-[7.5rem]">{pick(DEMO_TODAY.name)}</h1>
              <p className="mt-1 text-xl font-medium lg:text-2xl">{pick(DEMO_TODAY.focus)}</p>
              <MuscleTags className="mt-3" />
            </div>
            <div className="h-44 shrink-0 lg:hidden">
              <BodyFigure view="front" primary={DEMO_TODAY.primary} secondary={DEMO_TODAY.secondary} label={alt} />
            </div>
          </div>
          <Stats className="mt-6 border-y border-border py-4" size="lg" />
          <div className="mt-6 hidden max-w-md lg:block">
            <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />}>
              {t("today.start")}
            </Button>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-5 lg:mt-0">
          <div className="hidden h-80 justify-center gap-6 rounded-xl bg-sunken py-6 lg:flex">
            <BodyFigure view="front" primary={DEMO_TODAY.primary} secondary={DEMO_TODAY.secondary} label={alt} />
            <BodyFigure view="back" primary={DEMO_TODAY.primary} secondary={DEMO_TODAY.secondary} />
          </div>
          <ReadinessStepper />
        </div>
      </div>

      {/* الجوال: زر البداية مثبت فوق الشريط السفلي، دائمًا تحت الإبهام. */}
      <div className="h-24 lg:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-nav z-30 bg-linear-to-t from-bg from-70% to-transparent px-4 pt-6 pb-3 lg:hidden">
        <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />} className="mx-auto max-w-xl">
          {t("today.start")}
          <span className="ms-2 font-sans text-base font-medium opacity-80">
            <Num value={DEMO_TODAY.estMinutes} /> {t("unit.min.short")}
          </span>
        </Button>
      </div>
    </LabShell>
  );
}
