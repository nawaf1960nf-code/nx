"use client";

import { useState } from "react";
import { Num, useT } from "@/lib/i18n/react";
import { cn } from "@/components/ui";
import { doneCount, supersetTurn, type PlanItem, type PlanStep } from "@/lib/workout/plan";
import { useExercisePanel, type PanelCallbacks } from "./exercise-panel";
import { restText, useText } from "./shared";
import type { Workout } from "./use-workout";

/** تمرين واحد في الشاشة: التسجيل في جهة، و«آخر مرة» والعضلات في الجهة الأخرى على الشاشات العريضة. */
export function StraightView({ w, step, callbacks }: { w: Workout; step: PlanStep; callbacks: PanelCallbacks }) {
  const p = useExercisePanel({ w, step, item: step.items[0], callbacks });
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10" data-testid="straight" data-item={step.items[0].id}>
      <div className="flex flex-col gap-4">
        {p.info}
        {p.suggestion}
        {p.logged}
        {p.entry}
        {p.tools}
      </div>
      <aside className="mt-8 border-t border-border pt-6 lg:mt-0 lg:border-s lg:border-t-0 lg:ps-10 lg:pt-0">{p.aside}</aside>
    </div>
  );
}

function SupersetPanel({ w, step, item, callbacks, active }: { w: Workout; step: PlanStep; item: PlanItem; callbacks: PanelCallbacks; active: boolean }) {
  const p = useExercisePanel({ w, step, item, callbacks, active, heading: "h2" });
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10">
      <div className="flex flex-col gap-4">
        {p.info}
        {p.suggestion}
        {p.logged}
        {p.entry}
        {p.tools}
      </div>
      <aside className="mt-8 border-t border-border pt-6 lg:mt-0 lg:border-s lg:border-t-0 lg:ps-10 lg:pt-0">{p.aside}</aside>
    </div>
  );
}

/** السوبر ست: مجموعة من الأول ثم مجموعة من الثاني مباشرة، والراحة بعد الاثنين. */
export function SupersetView({ w, step, callbacks }: { w: Workout; step: PlanStep; callbacks: PanelCallbacks }) {
  const { t } = useT();
  const text = useText();
  const turn = supersetTurn(step, w.sets);
  // المستخدم يقدر يطالع التمرين الآخر؛ الاختيار يرجع للدور بعد كل تسجيل.
  const [picked, setPicked] = useState<{ index: number; at: number } | null>(null);
  const total = w.sets.length;
  const shown = picked && picked.at === total ? picked.index : turn;
  const item = step.items[shown];
  return (
    <div className="flex flex-col gap-4" data-testid="superset" data-turn={turn}>
      <div>
        <h1 className="text-2xl font-black">{t("workout.superset.title")}</h1>
        <p className="text-muted">{t("workout.superset.body", { rest: restText(t, step.restSec) })}</p>
      </div>
      <div role="tablist" aria-label={t("workout.superset.title")} className="grid grid-cols-2 gap-2">
        {step.items.map((it, index) => {
          const selected = index === shown;
          return (
            <button
              key={it.id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-testid={`superset-tab-${index}`}
              onClick={() => setPicked({ index, at: total })}
              className={cn("flex min-h-touch-lg flex-col items-start justify-center rounded-xl border px-3 py-2 text-start transition-ui", selected ? "border-fg bg-fg text-bg" : "border-border-strong bg-surface hover:bg-sunken")}
            >
              <span className="flex w-full items-baseline justify-between gap-2 text-xs">
                <span>{index === turn ? t("workout.superset.now") : t("workout.superset.then")}</span>
                <bdi dir="ltr" data-num="" className="font-display font-bold">
                  <Num value={Math.min(doneCount(w.sets, it.id), it.sets)} />/<Num value={it.sets} />
                </bdi>
              </span>
              <span className="line-clamp-2 font-bold leading-snug">{text(it.name)}</span>
            </button>
          );
        })}
      </div>
      <SupersetPanel key={item.id} w={w} step={step} item={item} callbacks={callbacks} active />
    </div>
  );
}
