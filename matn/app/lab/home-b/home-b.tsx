"use client";

import { Play } from "lucide-react";
import { useId, useState } from "react";
import { Button, Surface, cn } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { DEMO_TODAY } from "../_demo/data";
import { LabShell } from "../_components/lab-shell";
import {
  BodyPair,
  LEVELS,
  MuscleTags,
  READINESS_QUESTIONS,
  Stats,
  WeekLine,
  answeredCount,
  levelKey,
  type Level,
  type ReadinessDraft,
  type ReadinessKey,
} from "../_components/today-parts";

const BAR_HEIGHT: Record<Level, string> = { 1: "h-2.5", 2: "h-5", 3: "h-7" };

/** مستوى من ثلاثة أعمدة متصاعدة (مثل قوة الإشارة): ضغطة واحدة لكل سؤال. */
function LevelBars({
  question,
  value,
  onChange,
}: {
  question: (typeof READINESS_QUESTIONS)[number];
  value: Level | undefined;
  onChange: (level: Level) => void;
}) {
  const { t } = useT();
  const name = useId();
  const label = t(question.label);
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3">
      <span className="size-6 shrink-0 text-muted [&>svg]:size-full" aria-hidden="true">
        {question.icon}
      </span>
      <div className="min-w-24 flex-1">
        <p className="font-medium leading-snug">{label}</p>
        <p className={cn("text-sm", value ? "font-bold text-fg" : "text-subtle")} aria-hidden="true">
          {value ? t(levelKey(question.key, value)) : t("readiness.unanswered")}
        </p>
      </div>
      <div role="radiogroup" aria-label={label} className="flex shrink-0 items-end rounded-lg bg-sunken px-1">
        {LEVELS.map((level) => {
          const filled = value !== undefined && level <= value;
          return (
            <label
              key={level}
              className={cn(
                "flex size-touch cursor-pointer items-end justify-center rounded-md pb-2.5 transition-ui active:scale-95",
                "has-[:focus-visible]:outline-[0.1875rem] has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-solid",
              )}
            >
              <input
                type="radio"
                name={name}
                className="sr-only"
                checked={value === level}
                onChange={() => onChange(level)}
                aria-label={t(levelKey(question.key, level))}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "w-3 rounded-full transition-ui",
                  BAR_HEIGHT[level],
                  filled ? "bg-fg" : "bg-border-strong",
                )}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}

function ReadinessBars() {
  const { t } = useT();
  const [draft, setDraft] = useState<ReadinessDraft>({});
  const set = (key: ReadinessKey, level: Level) => setDraft((current) => ({ ...current, [key]: level }));
  return (
    <Surface as="section" tone="flat" padding="md" aria-labelledby="readiness-b">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="readiness-b" className="text-lg font-bold">
          {t("readiness.title")}
        </h2>
        <p className="text-sm text-muted" role="status">
          {t("readiness.progress", { n: answeredCount(draft) })}
        </p>
      </div>
      <div className="mt-2 flex flex-col gap-1.5">
        {READINESS_QUESTIONS.map((question) => (
          <LevelBars key={question.key} question={question} value={draft[question.key]} onChange={(level) => set(question.key, level)} />
        ))}
      </div>
    </Surface>
  );
}

export function HomeB() {
  const { t, pick } = useT();

  return (
    <LabShell sync="synced">
      <WeekLine />
      <div className="mt-3 lg:mt-6 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-10">
        {/* المسرح: الجسم هو بطل الشاشة، والعضلات المستهدفة مضاءة. */}
        <div className="relative overflow-hidden rounded-2xl bg-sunken">
          <BodyPair className="h-[17.5rem] px-6 pt-5 pb-3 lg:h-[30rem] lg:pt-8 lg:pb-5" />
        </div>

        <div className="mt-4 flex flex-col gap-4 lg:mt-0 lg:gap-6">
          <div>
            <p className="text-sm font-medium text-muted">{t("today.workout")}</p>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="pb-[0.12em] text-4xl font-black lg:text-6xl">{pick(DEMO_TODAY.name)}</h1>
              <p className="text-lg font-medium lg:text-xl">{pick(DEMO_TODAY.focus)}</p>
            </div>
            <MuscleTags className="mt-2" />
          </div>
          <Stats className="lg:border-y lg:border-border lg:py-4" size="md" />
          <Button size="xl" fullWidth iconStart={<Play fill="currentColor" />} className="lg:max-w-md">
            {t("today.start")}
          </Button>
          <ReadinessBars />
        </div>
      </div>
    </LabShell>
  );
}
