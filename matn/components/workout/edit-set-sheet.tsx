"use client";

import { Trash2 } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button, NumberStepper, Sheet, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { SetLog, Unit } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { gramsToField } from "@/lib/workout/entry";
import { gramsOf } from "./actions";
import { SetValue, maxWeightField } from "./shared";

type Shape = Pick<SetLog, "weightG" | "enteredValue" | "enteredUnit" | "reps" | "durationSec" | "distanceM">;

function shape(set: Partial<SetLog>): Shape {
  return {
    weightG: set.weightG ?? null,
    enteredValue: set.enteredValue ?? null,
    enteredUnit: set.enteredUnit ?? null,
    reps: set.reps ?? null,
    durationSec: set.durationSec ?? null,
    distanceM: set.distanceM ?? null,
  };
}

/** يعيد بناء القيمة قبل وبعد كل تعديل بالرجوع من القيمة الحالية للخلف. */
export function replayRevisions(current: SetLog, revisions: readonly { id: string; at: string; before: Partial<SetLog> }[]): { id: string; at: string; before: Shape; after: Shape }[] {
  const out: { id: string; at: string; before: Shape; after: Shape }[] = [];
  let state: Partial<SetLog> = current;
  for (let i = revisions.length - 1; i >= 0; i--) {
    const rev = revisions[i];
    const patch: Partial<SetLog> = { ...rev.before };
    // تعديل قديم بلا قيمة مدخلة: نعرض الوزن من الجرام.
    if ("weightG" in patch && !("enteredValue" in patch)) Object.assign(patch, { enteredValue: null, enteredUnit: null });
    const before = { ...state, ...patch };
    out.unshift({ id: rev.id, at: rev.at, before: shape(before), after: shape(state) });
    state = before;
  }
  return out;
}

/**
 * تعديل مجموعة مسجلة: كل تعديل يكتب سجل تعديل (قبل/بعد) يظهر هنا، والحذف ناعم مع تراجع.
 */
export function EditSetSheet({ set, unit, onClose }: { set: SetLog | null; unit: Unit; onClose: () => void }) {
  if (!set) return null;
  return <EditSetForm key={`${set.id}:${unit}`} set={set} unit={unit} onClose={onClose} />;
}

function EditSetForm({ set, unit, onClose }: { set: SetLog; unit: Unit; onClose: () => void }) {
  const { t, date } = useT();
  const toast = useToast();
  // القيمة المعروضة عند الفتح: قد تكون مقرّبة بعد تبديل الوحدة، فلا نعدّها تعديلًا إلا إذا غيّرها المستخدم.
  const [initialWeight] = useState(() => (set.enteredUnit === unit && set.enteredValue !== null ? set.enteredValue : gramsToField(set.weightG, unit)));
  const [weight, setWeight] = useState(initialWeight);
  const [reps, setReps] = useState(set.reps ?? 0);
  const [rir, setRir] = useState<number | null>(set.rir);
  const [durationSec, setDuration] = useState(set.durationSec ?? 0);
  const [distanceM, setDistance] = useState(set.distanceM ?? 0);
  const [busy, setBusy] = useState(false);
  const history = useLiveQuery(() => getRepo().getSetHistory(set.id), [set.id], []);

  const has = { weight: set.weightG !== null, reps: set.reps !== null, duration: set.durationSec !== null, distance: set.distanceM !== null };
  const unitLabel = t(unit === "kg" ? "unit.kg" : "unit.lb");

  const save = async () => {
    setBusy(true);
    try {
      const changes: Partial<SetLog> = {};
      if (has.weight) {
        const g = gramsOf(weight, unit);
        if (weight !== initialWeight && g !== set.weightG) Object.assign(changes, { weightG: g, enteredValue: weight, enteredUnit: unit });
      }
      if (has.reps && reps !== set.reps) changes.reps = reps;
      if (has.reps && rir !== set.rir) changes.rir = rir;
      if (has.duration && durationSec !== set.durationSec) changes.durationSec = durationSec;
      if (has.distance && distanceM !== set.distanceM) changes.distanceM = distanceM;
      if (Object.keys(changes).length > 0) {
        await getRepo().updateSet(set.id, changes);
        toast.show({ tone: "success", message: t("workout.edit.saved") });
      }
      onClose();
    } catch {
      toast.show({ tone: "danger", message: t("workout.edit.error") });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await getRepo().softDelete("sets", set.id);
      onClose();
      toast.show({
        message: t("workout.edit.deleted"),
        duration: 8000,
        action: { label: t("action.undo"), onClick: () => void getRepo().undoDelete("sets", set.id) },
      });
    } catch {
      toast.show({ tone: "danger", message: t("workout.edit.error") });
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("workout.edit.title", { n: set.setIndex + 1 })}
      description={date(new Date(set.performedAt), { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}
      footer={
        <div className="flex gap-2">
          <Button variant="danger" size="lg" iconStart={<Trash2 />} onClick={() => void remove()} data-testid="edit-delete" className="shrink-0 whitespace-nowrap">
            {t("action.delete")}
          </Button>
          <Button size="lg" fullWidth loading={busy} onClick={() => void save()} data-testid="edit-save">
            {t("action.save")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4" data-testid="edit-set">
        {has.weight && <NumberStepper label={t("workout.field.weight")} value={weight} onChange={setWeight} step={unit === "kg" ? 2.5 : 5} min={0} max={maxWeightField(unit)} unit={unitLabel} size="lg" />}
        {has.reps && <NumberStepper label={t("workout.field.reps")} value={reps} onChange={setReps} step={1} min={0} max={999} size="lg" />}
        {has.reps && <NumberStepper label={t("workout.field.rir")} value={rir ?? 0} onChange={(v) => setRir(v)} step={1} min={0} max={10} size="lg" />}
        {has.duration && <NumberStepper label={t("workout.field.duration")} value={durationSec} onChange={setDuration} step={5} min={0} max={36000} unit={t("unit.sec.short")} size="lg" />}
        {has.distance && <NumberStepper label={t("workout.field.distance")} value={distanceM} onChange={setDistance} step={5} min={0} max={99999} unit={t("workout.unit.m")} size="lg" />}

        <section aria-labelledby="edit-history">
          <h3 id="edit-history" className="font-sans text-sm font-bold text-muted">
            {t("workout.edit.history")}
          </h3>
          {history.length === 0 ? (
            <p className="mt-1 text-sm text-muted" data-testid="edit-history-empty">
              {t("workout.edit.history.none")}
            </p>
          ) : (
            <ol className="mt-1 divide-y divide-border" data-testid="edit-history-list">
              {replayRevisions(set, history).map((rev) => (
                <li key={rev.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span className="text-sm text-muted">{date(new Date(rev.at), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                  <span className="flex items-baseline gap-2 font-display font-bold">
                    <SetValue set={rev.before} unit={unit} className="text-muted line-through" />
                    <span aria-hidden="true" className="text-muted rtl:rotate-180">
                      →
                    </span>
                    <SetValue set={rev.after} unit={unit} />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </Sheet>
  );
}

