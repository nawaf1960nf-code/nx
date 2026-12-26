"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, Flame, History, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, ButtonLink, EmptyState, Sheet, Skeleton, SkeletonGroup, Tag, cn, useToast } from "@/components/ui";
import { EditSetSheet } from "@/components/workout/edit-set-sheet";
import { LastTime } from "@/components/workout/last-time";
import { useExerciseNames } from "@/components/workout/names";
import { Clock, SetValue } from "@/components/workout/shared";
import { getRepo } from "@/lib/db";
import { useLastPerformances } from "@/lib/db/hooks";
import type { SetLog } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { isBlockExerciseId } from "@/lib/workout/plan";
import { Stagger } from "@/components/ui/motion";

function ExerciseQuickView({ exerciseId, title, onClose }: { exerciseId: string | null; title: string; onClose: () => void }) {
  const userId = useUserId();
  const unit = useUnit();
  const { t } = useT();
  const performances = useLastPerformances(userId, exerciseId, 10);
  return (
    <Sheet open={exerciseId !== null} onClose={onClose} title={title} description={t("history.quick.body")}>
      <div data-testid="quick-view">{exerciseId && <LastTime performances={performances} unit={unit} machineBound={false} />}</div>
    </Sheet>
  );
}

/** تفاصيل جلسة: كل المجموعات قابلة للتعديل (مع سجل التعديل)، والمحذوف منها يُسترجع. */
export function SessionDetail() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const unit = useUnit();
  const { t, date, dir } = useT();
  const toast = useToast();
  const { name } = useExerciseNames();
  const session = useLiveQuery(() => (id ? getRepo().getRecord("sessions", id).then((s) => s ?? null) : Promise.resolve(null)), [id], undefined);
  const sets = useLiveQuery(() => (id ? getRepo().getSessionSets(id, { includeDeleted: true }) : Promise.resolve([])), [id], undefined);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [quick, setQuick] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const groups = useMemo(() => {
    const out: { exerciseId: string; sets: SetLog[] }[] = [];
    for (const s of sets ?? []) {
      if (s.deletedAt !== null) continue;
      let group = out.find((g) => g.exerciseId === s.exerciseId);
      if (!group) {
        group = { exerciseId: s.exerciseId, sets: [] };
        out.push(group);
      }
      group.sets.push(s);
    }
    return out;
  }, [sets]);

  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  if (!id || session === null) {
    return <EmptyState icon={<History />} title={t("summary.missing.title")} body={t("summary.missing.body")} action={<ButtonLink href="/history">{t("history.title")}</ButtonLink>} />;
  }
  if (session === undefined || sets === undefined) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </SkeletonGroup>
    );
  }

  const deleted = sets.filter((s) => s.deletedAt !== null);
  const sessionDeleted = session.deletedAt !== null;
  const durationSec = session.endedAt ? Math.max(0, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000)) : null;
  const liveEditing = editing ? (sets.find((s) => s.id === editing.id && s.deletedAt === null) ?? null) : null;

  const saveNote = async () => {
    if (note === null || note === (session.note ?? "")) return;
    try {
      await getRepo().updateRecord("sessions", session.id, { note });
      toast.show({ tone: "success", message: t("summary.note.saved") });
    } catch {
      toast.show({ tone: "danger", message: t("workout.edit.error") });
    }
  };

  const removeSession = async () => {
    try {
      await getRepo().softDelete("sessions", session.id);
      toast.show({ message: t("history.session.deleted"), duration: 8000, action: { label: t("action.undo"), onClick: () => void getRepo().undoDelete("sessions", session.id) } });
      router.push("/history");
    } catch {
      toast.show({ tone: "danger", message: t("workout.edit.error") });
    }
  };

  return (
    <div className="mx-auto max-w-3xl" data-testid="session-detail">
      <ButtonLink href="/history" variant="ghost" size="md" iconStart={<Back />} className="-ms-3 mb-1">
        {t("history.title")}
      </ButtonLink>
      <header className="mb-4">
        <p className="text-sm text-muted">{date(new Date(session.startedAt), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        <h1 className="pb-[0.1em] text-3xl font-black">{session.title}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 text-muted">
          {durationSec !== null && <Clock seconds={durationSec} className="font-sans font-medium" />}
          <span>{t("history.setsCount", { n: sets.filter((s) => s.deletedAt === null && s.kind === "work" && !isBlockExerciseId(s.exerciseId)).length })}</span>
          {session.status === "abandoned" && <Tag tone="neutral">{t("history.status.abandoned")}</Tag>}
        </p>
      </header>

      {sessionDeleted && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-soft p-4" data-testid="session-deleted">
          <p className="font-medium">{t("history.session.isDeleted")}</p>
          <Button variant="secondary" size="md" iconStart={<RotateCcw />} onClick={() => void getRepo().undoDelete("sessions", session.id)}>
            {t("history.restore")}
          </Button>
        </div>
      )}

      {groups.length === 0 ? (
        <p className="rounded-2xl bg-sunken p-4 text-muted" data-testid="session-empty">
          {t("history.session.empty")}
        </p>
      ) : (
        <Stagger as="ol" className="flex flex-col gap-4" data-testid="session-exercises">
          {groups.map((group) => {
            const block = isBlockExerciseId(group.exerciseId);
            return (
              <li key={group.exerciseId} className="plate rounded-2xl p-4" data-testid={`session-exercise-${group.exerciseId}`}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">{name(group.exerciseId)}</h2>
                  {!block && (
                    <Button variant="ghost" size="md" iconStart={<History />} onClick={() => setQuick(group.exerciseId)} data-testid="quick-open">
                      {t("history.quick.open")}
                    </Button>
                  )}
                </div>
                <ol className="mt-2 flex flex-wrap gap-2">
                  {group.sets.map((set, i) => (
                    <li key={set.id}>
                      <button
                        type="button"
                        onClick={() => setEditing(set)}
                        aria-label={t("workout.edit.open", { n: i + 1 })}
                        data-testid="history-set"
                        className={cn("flex min-h-touch items-center gap-2 rounded-lg border px-3 transition-ui hover:bg-sunken active:scale-95", set.kind === "warmup" ? "border-dashed border-border-strong text-muted" : "border-border-strong")}
                      >
                        {set.kind === "warmup" ? <Flame className="size-4" aria-hidden="true" /> : <Num value={i + 1} className="text-xs text-muted" />}
                        <SetValue set={set} unit={unit} className="font-display text-lg font-bold" />
                        {set.rir !== null && <span className="text-xs text-muted">{t("workout.rirShort", { n: set.rir })}</span>}
                        {set.isPR && <span className="size-2 rounded-full bg-accent" aria-label={t("workout.pr")} />}
                      </button>
                    </li>
                  ))}
                </ol>
              </li>
            );
          })}
        </Stagger>
      )}

      {deleted.length > 0 && !sessionDeleted && (
        <section className="mt-6" aria-labelledby="deleted-sets" data-testid="session-deleted-sets">
          <h2 id="deleted-sets" className="text-lg font-bold">
            {t("history.deleted.sets")}
          </h2>
          <p className="text-sm text-muted">{t("history.deleted.body")}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {deleted.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border border-dashed border-border-strong p-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted">{name(s.exerciseId)}</span>
                  <SetValue set={s} unit={unit} className="font-display text-lg font-bold" />
                </span>
                <Button variant="secondary" size="md" iconStart={<RotateCcw />} onClick={() => void getRepo().undoDelete("sets", s.id)} data-testid="restore-set">
                  {t("history.restore")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <label className="mt-6 flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t("summary.note")}</span>
        <textarea
          value={note ?? session.note ?? ""}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => void saveNote()}
          rows={3}
          maxLength={2000}
          placeholder={t("summary.note.placeholder")}
          className="min-h-24 w-full rounded-md border border-border-strong bg-surface px-4 py-3 text-base text-fg placeholder:text-subtle hover:border-fg"
        />
      </label>

      {!sessionDeleted && (
        <Button variant="ghost" size="md" iconStart={<Trash2 />} onClick={() => void removeSession()} className="mt-6 text-danger" data-testid="delete-session">
          {t("history.session.delete")}
        </Button>
      )}

      <EditSetSheet set={liveEditing} unit={unit} onClose={() => setEditing(null)} />
      <ExerciseQuickView exerciseId={quick} title={quick ? name(quick) : ""} onClose={() => setQuick(null)} />
    </div>
  );
}
