"use client";

import { ArrowLeftRight, BookmarkPlus, Clock, Dumbbell, Layers, Play, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { ExerciseRow } from "@/components/library/exercise-row";
import { Button, IconButton, Sheet, useToast } from "@/components/ui";
import type { ProgramDay, ProgramItem, Target } from "@/lib/domain/types";
import type { ExerciseIndexEntry, ExerciseLibrary } from "@/lib/exercises";
import { Num, useT } from "@/lib/i18n/react";
import { dayItems, daySets, targetAfterSwap, withItems } from "./day-utils";

function TargetText({ item }: { item: ProgramItem }) {
  const { t } = useT();
  const target: Target = item.target;
  const text =
    target.kind === "reps"
      ? target.min === target.max
        ? t("preview.setsRepsFixed", { sets: item.sets, reps: target.min })
        : t("preview.setsReps", { sets: item.sets, min: target.min, max: target.max })
      : target.kind === "time"
        ? t("preview.setsTime", { sets: item.sets, sec: target.seconds })
        : target.kind === "distance"
          ? `${item.sets} × ${target.meters} m`
          : `${item.sets} × AMRAP`;
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm">
      <bdi dir="ltr" className="font-display font-bold tabular-nums text-fg">
        {text}
      </bdi>
      <span className="text-muted">{t("preview.rest", { sec: item.restSec })}</span>
    </span>
  );
}

export interface WorkoutPreviewProps {
  day: ProgramDay;
  library: ExerciseLibrary;
  warnings?: readonly string[];
  onChange: (day: ProgramDay) => void;
  /** الفعل الأساسي: بدء التمرين إن كانت شاشته موجودة، وإلا الحفظ في «تماريني المحفوظة». */
  primary: { kind: "start" | "save"; busy: boolean; onClick: () => void } | null;
  note?: string;
}

/** معاينة التمرين المبني: التمارين، المجموعات والتكرارات، الوقت التقديري، مع حذف وتبديل. */
export function WorkoutPreview({ day, library, warnings = [], onChange, primary, note }: WorkoutPreviewProps) {
  const { t, tn, pick } = useT();
  const toast = useToast();
  const [swapping, setSwapping] = useState<ProgramItem | null>(null);
  const items = dayItems(day);
  const byId = (id: string) => library.get(id);

  const remove = (item: ProgramItem) => {
    const before = day;
    onChange(withItems(day, items.filter((other) => other.id !== item.id), byId));
    const entry = byId(item.exerciseId);
    toast.show({
      message: t("preview.removed", { name: entry ? pick(entry.name) : item.exerciseId }),
      action: { label: t("action.undo"), onClick: () => onChange(before) },
    });
  };

  const swap = (item: ProgramItem, next: ExerciseIndexEntry) => {
    const others = library.alternativesFor(next.id, undefined, 4).map((alt) => alt.id);
    onChange(
      withItems(
        day,
        items.map((other) =>
          other.id === item.id ? { ...other, exerciseId: next.id, target: targetAfterSwap(other.target, next), alternativeIds: [item.exerciseId, ...others.filter((id) => id !== item.exerciseId)].slice(0, 3) } : other,
        ),
        byId,
      ),
    );
    setSwapping(null);
  };

  const used = new Set(items.map((item) => item.exerciseId));
  const swapOptions = swapping
    ? [...swapping.alternativeIds.map(byId), ...library.alternativesFor(swapping.exerciseId, undefined, 8)]
        .filter((entry): entry is ExerciseIndexEntry => Boolean(entry) && !used.has(entry!.id))
        .filter((entry, index, list) => list.findIndex((other) => other.id === entry.id) === index)
        .slice(0, 8)
    : [];
  const swappingEntry = swapping ? byId(swapping.exerciseId) : undefined;

  return (
    <div data-testid="workout-preview" className="flex flex-col gap-4">
      <dl aria-label={t("preview.summary")} className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            [<Clock key="i" />, t("preview.est"), <Num key="v" value={day.estMinutes} />, t("unit.min.short"), "minutes"],
            [<Dumbbell key="i" />, t("today.exercises"), <Num key="v" value={items.length} />, "", "exercises"],
            [<Layers key="i" />, t("today.sets"), <Num key="v" value={daySets(day)} />, "", "sets"],
          ] as const
        ).map(([icon, label, value, unit, id]) => (
          <div key={id} className="rounded-xl bg-sunken px-2 py-3">
            <dt className="flex items-center justify-center gap-1.5 text-xs text-muted">
              <span className="size-3.5 [&>svg]:size-full" aria-hidden="true">
                {icon}
              </span>
              {label}
            </dt>
            <dd className="mt-0.5 font-display text-2xl font-bold" data-testid={`preview-${id}`}>
              {value}
              {unit && <span className="ms-1 text-sm font-medium text-muted">{unit}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {warnings.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl bg-accent-soft p-4" role="note">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-accent-ink" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-bold">{t("preview.warnings")}</p>
            <ul className="mt-1 flex flex-col gap-1 text-sm text-muted">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className="rounded-xl bg-sunken p-4 text-muted">{t("preview.empty")}</p>
      ) : (
        <ol className="divide-y divide-border" data-testid="preview-items">
          {items.map((item) => {
            const entry = byId(item.exerciseId);
            if (!entry) return null;
            const name = pick(entry.name);
            return (
              <li key={item.id} data-testid="preview-item" data-exercise-id={entry.id}>
                <ExerciseRow
                  entry={entry}
                  detail={<TargetText item={item} />}
                  trailing={
                    <span className="flex shrink-0">
                      <IconButton label={t("preview.swap", { name })} icon={<ArrowLeftRight />} onClick={() => setSwapping(item)} data-action="swap" />
                      <IconButton label={t("preview.remove", { name })} icon={<Trash2 />} onClick={() => remove(item)} data-action="remove" />
                    </span>
                  }
                />
              </li>
            );
          })}
        </ol>
      )}

      {primary && items.length > 0 && (
        <div className="sticky bottom-[calc(var(--nav-h)+var(--safe-bottom)+0.5rem)] z-10 flex flex-col gap-2 lg:bottom-4">
          <Button
            size="lg"
            fullWidth
            loading={primary.busy}
            iconStart={primary.kind === "start" ? <Play /> : <BookmarkPlus />}
            onClick={primary.onClick}
            data-testid="preview-primary"
            data-kind={primary.kind}
            className="shadow-e2"
          >
            {primary.busy ? t("action.saving") : primary.kind === "start" ? t("preview.start") : t("preview.save")}
          </Button>
        </div>
      )}
      {note && <p className="text-sm text-muted">{note}</p>}
      <p className="sr-only" role="status">
        {tn("count.exercises", items.length)}
      </p>

      <Sheet open={swapping !== null} onClose={() => setSwapping(null)} title={t("preview.swap.title", { name: swappingEntry ? pick(swappingEntry.name) : "" })}>
        {swapping &&
          (swapOptions.length === 0 ? (
            <p className="text-muted">{t("preview.swap.none")}</p>
          ) : (
            <ul className="divide-y divide-border" data-testid="swap-options">
              {swapOptions.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => swap(swapping, option)}
                    data-exercise-id={option.id}
                    className="flex min-h-touch-lg w-full items-center gap-3 rounded-md px-1 py-2 text-start transition-ui hover:bg-sunken active:bg-border"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display font-bold">{pick(option.name)}</span>
                      <bdi className="block truncate text-sm text-muted">{pick({ ar: option.name.en, en: option.name.ar })}</bdi>
                    </span>
                    <ArrowLeftRight className="size-5 shrink-0 text-subtle" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </Sheet>
    </div>
  );
}
