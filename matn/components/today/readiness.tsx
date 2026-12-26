"use client";

import { Activity, BatteryMedium, Check, MoonStar, SkipForward } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button, Sheet, Surface, cn } from "@/components/ui";
import { useReasonText } from "@/components/workout/shared";
import type { Readiness } from "@/lib/domain/types";
import { assessReadiness, type ReadinessAdjustment } from "@/lib/engine";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import type { ReadinessChoice } from "@/lib/workout/store";

export type ReadinessKey = keyof Readiness;
export type Level = 1 | 2 | 3;
export type ReadinessDraft = Partial<Record<ReadinessKey, Level>>;

export const QUESTIONS: ReadonlyArray<{ key: ReadinessKey; label: MessageKey; icon: ReactNode }> = [
  { key: "sleep", label: "readiness.sleep", icon: <MoonStar /> },
  { key: "fatigue", label: "readiness.fatigue", icon: <BatteryMedium /> },
  { key: "soreness", label: "readiness.soreness", icon: <Activity /> },
];
const LEVELS: readonly Level[] = [1, 2, 3];
const levelKey = (key: ReadinessKey, level: Level) => `readiness.${key}.${level}` as MessageKey;
const BAR_HEIGHT: Record<Level, string> = { 1: "h-2.5", 2: "h-5", 3: "h-7" };

export function isComplete(draft: ReadinessDraft): draft is Readiness {
  return draft.sleep !== undefined && draft.fatigue !== undefined && draft.soreness !== undefined;
}

/** صف سؤال بثلاثة أعمدة متصاعدة: ضغطة واحدة لكل سؤال. */
function LevelBars({ question, value, onChange }: { question: (typeof QUESTIONS)[number]; value: Level | undefined; onChange: (level: Level) => void }) {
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
              <input type="radio" name={name} className="sr-only" checked={value === level} onChange={() => onChange(level)} aria-label={t(levelKey(question.key, level))} data-testid={`readiness-${question.key}-${level}`} />
              <span aria-hidden="true" className={cn("w-3 rounded-full transition-ui", BAR_HEIGHT[level], filled ? "bg-fg" : "bg-border-strong")} />
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** الجاهزية داخل الصفحة: لمن يحب يجاوب قبل ما يضغط ابدأ. تُحفظ عند اكتمال الثلاثة. */
export function ReadinessRows({ value, onSave }: { value: Readiness | null; onSave: (readiness: Readiness) => void }) {
  const { t } = useT();
  const [draft, setDraft] = useState<ReadinessDraft>(value ?? {});
  // قيمة محفوظة وصلت من القاعدة (أو من الورقة): تُعرض بدل المسودة.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value) setDraft(value);
  }
  const set = (key: ReadinessKey, level: Level) => {
    const next = { ...draft, [key]: level };
    setDraft(next);
    if (isComplete(next)) onSave(next);
  };
  const answered = QUESTIONS.filter((q) => draft[q.key] !== undefined).length;
  return (
    <Surface as="section" tone="flat" padding="md" aria-labelledby="readiness-rows" data-testid="readiness-rows">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="readiness-rows" className="text-lg font-bold">
          {t("readiness.title")}
        </h2>
        <p className="text-sm text-muted" role="status">
          {answered === 3 ? t("readiness.done") : t("readiness.progress", { n: answered })}
        </p>
      </div>
      <div className="mt-2 flex flex-col gap-1.5">
        {QUESTIONS.map((question) => (
          <LevelBars key={question.key} question={question} value={draft[question.key]} onChange={(level) => set(question.key, level)} />
        ))}
      </div>
    </Surface>
  );
}

/** ما يغيّره تعديل المدرب، كنص قصير. */
export function adjustmentChanges(t: ReturnType<typeof useT>["t"], adj: ReadinessAdjustment): string[] {
  const out: string[] = [];
  if (adj.loadFactor < 1) out.push(t("readiness.change.load", { pct: Math.round((1 - adj.loadFactor) * 100) }));
  if (adj.setsDelta < 0) out.push(t("readiness.change.sets"));
  if (adj.rirDelta > 0) out.push(t("readiness.change.rir", { n: adj.rirDelta }));
  return out;
}

/** رأي المدرب بعد الجاهزية: السبب + قبول التعديل أو البقاء على الخطة. */
export function CoachVerdict({
  adjustment,
  choice,
  onChoose,
  compact = false,
}: {
  adjustment: ReadinessAdjustment;
  choice: ReadinessChoice | null;
  onChoose: (choice: ReadinessChoice) => void;
  compact?: boolean;
}) {
  const { t } = useT();
  const reason = useReasonText("kg");
  const changes = adjustmentChanges(t, adjustment);
  const adjusts = changes.length > 0;
  return (
    <div className={cn("rounded-xl p-4", adjusts ? "bg-accent-soft" : "bg-success-soft")} data-testid="coach-verdict" data-level={adjustment.level}>
      <p className="text-sm font-bold">{t("readiness.coach")}</p>
      <p className="mt-1" data-testid="coach-reason">
        {reason(adjustment.reason)}
      </p>
      {adjusts && (
        <>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            {changes.map((c) => (
              <li key={c} className="flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-accent-graphic" aria-hidden="true" />
                {c}
              </li>
            ))}
          </ul>
          <div className={cn("mt-3 grid gap-2", compact ? "grid-cols-2" : "sm:grid-cols-2")} role="group" aria-label={t("readiness.choice")}>
            {(["accept", "keep"] as const).map((value) => {
              const selected = choice === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`readiness-${value}`}
                  onClick={() => onChoose(value)}
                  className={cn(
                    "flex min-h-touch items-center justify-center gap-2 rounded-lg border px-3 text-center font-display font-bold transition-ui active:scale-[0.98]",
                    selected ? "border-fg bg-fg text-bg" : "border-border-strong bg-surface text-fg hover:bg-sunken",
                  )}
                >
                  {selected && <Check className="size-4 shrink-0" strokeWidth={3} aria-hidden="true" />}
                  {t(value === "accept" ? "readiness.accept" : "readiness.keep")}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export interface ReadinessSheetProps {
  open: boolean;
  onClose: () => void;
  /** جاهزية مسجلة مسبقًا: الورقة تفتح على رأي المدرب مباشرة. */
  initial: Readiness | null;
  onAnswered: (readiness: Readiness) => void;
  /** يبدأ التمرين: null = تخطّى الأسئلة. */
  onStart: (result: { readiness: Readiness; choice: ReadinessChoice } | null) => void;
  busy: boolean;
}

/** أسئلة الجاهزية واحدًا واحدًا عند ضغط «ابدأ»، ثم رأي المدرب. قابلة للتخطي. */
export function ReadinessSheet({ open, onClose, initial, onAnswered, onStart, busy }: ReadinessSheetProps) {
  const { t } = useT();
  const [draft, setDraft] = useState<ReadinessDraft>({});
  const [choice, setChoice] = useState<ReadinessChoice | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(initial ?? {});
      setChoice(null);
    }
  }

  const step = QUESTIONS.findIndex((q) => draft[q.key] === undefined);
  const complete = isComplete(draft);
  const adjustment = complete ? assessReadiness(draft) : null;
  const needsChoice = adjustment !== null && (adjustment.setsDelta !== 0 || adjustment.rirDelta !== 0 || adjustment.loadFactor !== 1);

  const answer = (key: ReadinessKey, level: Level) => {
    const next = { ...draft, [key]: level };
    setDraft(next);
    if (isComplete(next)) onAnswered(next);
  };

  const question = step >= 0 ? QUESTIONS[step] : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("readiness.title")}
      description={question ? t("readiness.step", { n: step + 1 }) : t("readiness.done")}
      footer={
        question ? (
          <Button variant="ghost" size="md" iconStart={<SkipForward />} onClick={() => onStart(null)} loading={busy} data-testid="readiness-skip">
            {t("readiness.skip")}
          </Button>
        ) : (
          <Button
            size="xl"
            fullWidth
            loading={busy}
            disabled={needsChoice && choice === null}
            onClick={() => complete && onStart({ readiness: draft, choice: needsChoice ? (choice ?? "keep") : "keep" })}
            data-testid="readiness-start"
          >
            {busy ? t("today.starting") : t("today.start")}
          </Button>
        )
      }
    >
      {question ? (
        <div data-testid="readiness-question" data-key={question.key}>
          <div className="flex items-center gap-3">
            <span className="size-8 shrink-0 text-muted [&>svg]:size-full" aria-hidden="true">
              {question.icon}
            </span>
            <h3 className="font-display text-2xl font-extrabold">{t(question.label)}</h3>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label={t(question.label)}>
            {LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                data-testid={`sheet-${question.key}-${level}`}
                onClick={() => answer(question.key, level)}
                className="flex min-h-28 flex-col items-center justify-end gap-3 rounded-xl border border-border-strong bg-surface px-2 pb-4 pt-5 font-display text-lg font-bold transition-ui hover:bg-sunken active:scale-[0.97] active:bg-border"
              >
                <span className="flex items-end gap-1" aria-hidden="true">
                  {LEVELS.map((bar) => (
                    <span key={bar} className={cn("w-2.5 rounded-full", BAR_HEIGHT[bar], bar <= level ? "bg-fg" : "bg-border")} />
                  ))}
                </span>
                {t(levelKey(question.key, level))}
              </button>
            ))}
          </div>
        </div>
      ) : (
        adjustment && <CoachVerdict adjustment={adjustment} choice={choice} onChoose={setChoice} compact />
      )}
    </Sheet>
  );
}
