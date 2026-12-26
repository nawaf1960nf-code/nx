"use client";

import { useId, useMemo, useState } from "react";
import { Button, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { parseInteger } from "@/lib/units";
import { getBuiltinPrograms } from "@/lib/programs";
import { diffOutline, readOutline, type Outline } from "@/lib/trainer";
import { SELECT, TEXTAREA, useAct, useExerciseName } from "./shared";

/** حقل عدد صحيح: النص حر أثناء الكتابة (يمكن مسحه)، والقيمة تُرسل فقط إذا كانت ضمن المدى؛ عند الخروج يرجع النص للقيمة المعتمدة. */
function IntField({ label, value, min, max, onChange, testId }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; testId: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      label={label}
      inputMode="numeric"
      dir="ltr"
      autoComplete="off"
      className="w-20"
      value={text ?? String(value)}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseInteger(e.target.value);
        if (n !== null && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => setText(null)}
      data-testid={testId}
    />
  );
}

/**
 * المدرب يبني اقتراحًا: يختار الأساس (برنامج العميل الحالي أو برنامج جاهز) ويعدّل عدد المجموعات ومدى التكرارات.
 * يُرسل الفرق فقط؛ لا يُكتب شيء في بيانات العميل حتى يقبل هو على جهازه.
 */
export function ProposalEditor({ linkId, current, onSent, onCancel }: { linkId: string; current: Outline | null; onSent: () => void; onCancel: () => void }) {
  const { t, pick } = useT();
  const act = useAct();
  const nameOf = useExerciseName();
  const baseId = useId();
  const builtins = useMemo(() => getBuiltinPrograms().map((p) => readOutline(p)).filter((o): o is Outline => o !== null), []);
  const [base, setBase] = useState<string>(current ? "current" : builtins[0] ? `builtin:${builtins[0].id}` : "");
  const original = base === "current" ? current : (builtins.find((b) => `builtin:${b.id}` === base) ?? null);
  // التعديلات مفهرسة بالأساس: تغيير الأساس يبدأ من أصله بلا تعديلات قديمة.
  const [edits, setEdits] = useState<Record<string, Outline>>({});
  const edited = (base && edits[base]) || original;
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const changes = original && edited ? diffOutline(original, edited) : [];

  const patch = (dayId: string, itemId: string, change: { sets?: number; min?: number; max?: number }) => {
    if (!edited) return;
    const next: Outline = {
      ...edited,
      days: edited.days.map((d) =>
        d.id !== dayId
          ? d
          : {
              ...d,
              items: d.items.map((it) => {
                if (it.id !== itemId) return it;
                const reps = it.reps ? { min: change.min ?? it.reps.min, max: change.max ?? it.reps.max } : null;
                // المدى يبقى صالحًا: الأدنى لا يتجاوز الأعلى.
                if (reps && reps.min > reps.max) {
                  if (change.min !== undefined) reps.max = reps.min;
                  else reps.min = reps.max;
                }
                return { ...it, sets: change.sets ?? it.sets, reps };
              }),
            },
      ),
    };
    setEdits((e) => ({ ...e, [base]: next }));
  };

  const send = async () => {
    if (title.trim().length < 1) return setError(t("trainer.proposal.title.required"));
    setError(undefined);
    setBusy(true);
    const res = await act("/api/trainer/proposal", "POST", { linkId, base, title: title.trim(), note: note.trim(), adjustments: changes });
    setBusy(false);
    if (res) onSent();
  };

  if (!original || !edited) return <p className="text-muted">{t("trainer.proposal.noBase")}</p>;

  return (
    <div className="flex flex-col gap-4" data-testid="proposal-editor">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${baseId}-base`} className="text-sm font-medium">{t("trainer.proposal.base")}</label>
        <select id={`${baseId}-base`} className={SELECT} value={base} onChange={(e) => setBase(e.target.value)} data-testid="proposal-base">
          {current && <option value="current">{t("trainer.proposal.base.current")}: {pick(current.title)}</option>}
          {builtins.map((b) => (
            <option key={b.id} value={`builtin:${b.id}`}>
              {pick(b.title)}
            </option>
          ))}
        </select>
        <p className="text-sm text-muted">{t(base === "current" ? "trainer.proposal.base.current.hint" : "trainer.proposal.base.builtin.hint")}</p>
      </div>
      <Input label={t("trainer.proposal.title")} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} error={error} className="max-w-xl" data-testid="proposal-title" />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${baseId}-note`} className="text-sm font-medium">{t("trainer.proposal.note")}</label>
        <textarea id={`${baseId}-note`} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={TEXTAREA} data-testid="proposal-note" />
      </div>
      {edited.days.map((day) => (
        <div key={day.id} data-testid="proposal-day" data-day={day.id}>
          <h4 className="font-display font-bold">{pick(day.name)}</h4>
          {day.items.length === 0 ? (
            <p className="text-sm text-muted">{t("trainer.program.dayEmpty")}</p>
          ) : (
            <ul className="mt-1 flex flex-col divide-y divide-border">
              {day.items.map((it) => {
                const orig = original.days.find((d) => d.id === day.id)?.items.find((i) => i.id === it.id);
                const changed = orig !== undefined && (orig.sets !== it.sets || orig.reps?.min !== it.reps?.min || orig.reps?.max !== it.reps?.max);
                return (
                  <li key={it.id} className="flex flex-wrap items-end gap-x-4 gap-y-2 py-3" data-testid="proposal-item" data-item={it.id} data-changed={changed}>
                    <p className="min-w-0 basis-full font-medium sm:basis-0 sm:grow">
                      {nameOf(it.exerciseId, it.name)}
                      {changed && <span className="ms-2 text-sm font-normal text-accent">{t("trainer.proposal.changed")}</span>}
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                      <IntField label={t("trainer.proposal.sets")} value={it.sets} min={1} max={20} onChange={(v) => patch(day.id, it.id, { sets: v })} testId="proposal-sets" />
                      {it.reps && (
                        <>
                          <IntField label={t("trainer.proposal.repsMin")} value={it.reps.min} min={1} max={100} onChange={(v) => patch(day.id, it.id, { min: v })} testId="proposal-reps-min" />
                          <IntField label={t("trainer.proposal.repsMax")} value={it.reps.max} min={1} max={100} onChange={(v) => patch(day.id, it.id, { max: v })} testId="proposal-reps-max" />
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
      <p className="text-sm text-muted" data-testid="proposal-change-count" data-count={changes.length}>
        {changes.length === 0 ? t(base === "current" ? "trainer.proposal.noChanges.current" : "trainer.proposal.noChanges.builtin") : t("trainer.proposal.changes", { n: changes.length })}
      </p>
      <div className="flex flex-wrap gap-2">
        {/* اقتراح على البرنامج الحالي بلا أي تعديل لا معنى له: زر الإرسال لا يظهر حتى يوجد تغيير. */}
        {(changes.length > 0 || base !== "current") && (
          <Button size="lg" loading={busy} onClick={() => void send()} data-testid="proposal-send">
            {t("trainer.proposal.send")}
          </Button>
        )}
        <Button variant="ghost" size="lg" onClick={onCancel}>
          {t("action.cancel")}
        </Button>
      </div>
      <p className="text-sm text-muted">{t("trainer.proposal.safety")}</p>
    </div>
  );
}
