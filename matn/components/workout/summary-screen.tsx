"use client";

import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarCheck, Check, CircleDashed, Dumbbell, Trophy } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { isRouteReady } from "@/components/shell/nav";
import { ButtonLink, EmptyState, Skeleton, SkeletonGroup, Tag, cn, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { SetLog } from "@/lib/domain/types";
import { MACHINE_BOUND_LOAD_TYPES, detectSetPRs, type PR } from "@/lib/engine";
import { Num, useT } from "@/lib/i18n/react";
import { useSettings, useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { workoutPrefs } from "@/lib/workout/entry";
import { usePrefersReducedMotion } from "@/lib/workout/hooks";
import { buildSteps, isBlockExerciseId, isStepComplete, stepDone, type PlanStep } from "@/lib/workout/plan";
import { exerciseHistory } from "@/lib/workout/session";
import { playCue, setSoundEnabled } from "@/lib/workout/sound";
import { loadPlan, type SessionPlan } from "@/lib/workout/store";
import { formatClock } from "@/lib/workout/timer";
import { useExerciseNames } from "./names";
import { Clock, SetValue, useReasonText, useText } from "./shared";

interface FoundPR {
  pr: PR;
  set: SetLog;
}

const PR_RANK: Record<PR["kind"], number> = { weight: 0, e1rm: 1, reps_at_weight: 2, reps: 3, duration: 4, distance: 5, volume: 6 };

/** أرقام قياسية في الجلسة مقارنةً بما قبلها فقط (نفس النادي لأوزان الأجهزة). أفضل رقم لكل تمرين. */
async function findPRs(userId: string, sessionId: string, gymId: string | null, sets: readonly SetLog[]): Promise<FoundPR[]> {
  const byExercise = new Map<string, SetLog[]>();
  for (const s of sets) {
    if (s.kind !== "work" || s.deletedAt !== null || isBlockExerciseId(s.exerciseId)) continue;
    const list = byExercise.get(s.exerciseId) ?? [];
    list.push(s);
    byExercise.set(s.exerciseId, list);
  }
  const out: FoundPR[] = [];
  for (const [exerciseId, list] of byExercise) {
    const first = list[0].performedAt;
    const prior = (await exerciseHistory(userId, exerciseId)).filter(
      (s) => s.sessionId !== sessionId && s.deletedAt === null && s.performedAt < first && (!MACHINE_BOUND_LOAD_TYPES.includes(s.loadType) || s.gymId === gymId),
    );
    if (prior.length === 0) continue;
    let best: FoundPR | null = null;
    for (const set of list) {
      for (const pr of detectSetPRs(set, prior)) {
        if (!best || PR_RANK[pr.kind] < PR_RANK[best.pr.kind] || (pr.kind === best.pr.kind && pr.value > best.pr.value)) best = { pr, set };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

function Celebration({ count }: { count: number }) {
  const { t } = useT();
  return (
    <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl bg-accent-soft p-5" data-testid="pr-celebration">
      <span className="relative flex size-16 shrink-0 items-center justify-center">
        <span className="absolute inset-0 rounded-full border-2 border-accent motion-safe:animate-ping motion-reduce:hidden" style={{ animationIterationCount: 2 }} aria-hidden="true" />
        <span className="flex size-16 items-center justify-center rounded-full bg-accent text-on-accent motion-safe:animate-pop-in">
          <Trophy className="size-8" aria-hidden="true" />
        </span>
      </span>
      <div>
        <p className="font-display text-2xl font-extrabold">{count === 1 ? t("summary.pr.one") : t("summary.pr.many", { n: count })}</p>
        <p className="text-muted">{t("summary.pr.body")}</p>
      </div>
    </div>
  );
}

/** ملخص الجلسة: ما تم وما تُخطّي، الأرقام القياسية، وملاحظة. */
export function SummaryScreen() {
  const id = useSearchParams().get("id");
  const userId = useUserId();
  const unit = useUnit();
  const settings = useSettings();
  const { t, date } = useT();
  const text = useText();
  const toast = useToast();
  const reduced = usePrefersReducedMotion();
  const session = useLiveQuery(() => (id ? getRepo().getRecord("sessions", id).then((s) => s ?? null) : Promise.resolve(null)), [id], undefined);
  const sets = useLiveQuery(() => (id ? getRepo().getSessionSets(id) : Promise.resolve([])), [id], undefined);
  const [plan, setPlan] = useState<SessionPlan | null | undefined>(undefined);
  const [prs, setPrs] = useState<FoundPR[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { name } = useExerciseNames(plan?.facts);
  const reasonText = useReasonText(unit, (exerciseId) => ({ ar: name(exerciseId), en: name(exerciseId) }));

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void loadPlan(id)
      .catch(() => null)
      .then((p) => !cancelled && setPlan(p));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const gymId = session?.gymId ?? null;
  const setsKey = sets?.map((s) => `${s.id}:${s.rev}`).join(",");
  useEffect(() => {
    if (!id || !sets) return;
    let cancelled = false;
    void findPRs(userId, id, gymId, sets)
      .catch(() => [])
      .then((found) => !cancelled && setPrs(found));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setsKey يلخّص محتوى sets
  }, [id, userId, gymId, setsKey]);

  // صوت خفيف مرة واحدة عند ظهور الأرقام القياسية (إن كان الصوت مفعّلًا).
  const played = useRef(false);
  const soundOn = settings ? workoutPrefs(settings).sound : false;
  useEffect(() => {
    if (played.current || !prs || prs.length === 0 || !settings) return;
    played.current = true;
    setSoundEnabled(soundOn);
    if (soundOn) playCue("pr");
  }, [prs, settings, soundOn]);

  const steps: PlanStep[] = useMemo(() => (plan ? buildSteps(plan.day, { swaps: plan.swaps, adjust: plan.adjust, lookup: (x) => plan.facts[x] }) : []), [plan]);

  if (!id || session === null) {
    return <EmptyState icon={<Dumbbell />} title={t("summary.missing.title")} body={t("summary.missing.body")} action={<ButtonLink href="/">{t("workout.none.action")}</ButtonLink>} />;
  }
  if (session === undefined || sets === undefined || plan === undefined) {
    return (
      <SkeletonGroup className="flex flex-col gap-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </SkeletonGroup>
    );
  }

  const work = sets.filter((s) => s.kind === "work" && !isBlockExerciseId(s.exerciseId));
  const durationSec = session.endedAt ? Math.max(0, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000)) : 0;
  const doneSteps = steps.filter((s) => isStepComplete(s, sets));
  const partial = steps.filter((s) => !isStepComplete(s, sets) && stepDone(s, sets) > 0);
  const skipped = steps.filter((s) => stepDone(s, sets) === 0 && !s.items.some((it) => sets.some((x) => x.itemId === it.id)));
  const circuitTimes = sets.filter((s) => isBlockExerciseId(s.exerciseId));
  const stepLabel = (s: PlanStep) => (s.kind === "circuit" ? t("workout.kind.circuit") : s.items.map((i) => text(i.name)).join(" + "));
  const noteValue = note ?? session.note ?? "";

  const saveNote = async () => {
    if (note === null || note === (session.note ?? "")) return;
    try {
      await getRepo().updateRecord("sessions", session.id, { note });
      toast.show({ tone: "success", message: t("summary.note.saved") });
    } catch {
      toast.show({ tone: "danger", message: t("workout.edit.error") });
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6" data-testid="summary" data-reduced={reduced}>
      <div>
        <p className="flex items-center gap-2 text-sm font-medium text-success">
          <Check className="size-5" strokeWidth={3} aria-hidden="true" />
          {session.status === "abandoned" ? t("summary.abandoned") : t("summary.kicker")}
        </p>
        <h1 className="pb-[0.1em] text-3xl font-black lg:text-4xl">{session.title}</h1>
        <p className="text-muted">{date(new Date(session.startedAt), { weekday: "long", day: "numeric", month: "long" })}</p>
      </div>

      {prs && prs.length > 0 && <Celebration count={prs.length} />}

      <dl className="grid grid-cols-3 divide-x divide-border rounded-2xl border border-border bg-surface rtl:divide-x-reverse">
        {[
          { id: "time", label: t("summary.time"), value: <Clock seconds={durationSec} /> },
          { id: "sets", label: t("summary.sets"), value: <Num value={work.length} /> },
          { id: "exercises", label: t("summary.exercises"), value: steps.length > 0 ? <bdi dir="ltr" data-num="">{doneSteps.length + partial.length}/{steps.length}</bdi> : <Num value={new Set(work.map((s) => s.exerciseId)).size} /> },
        ].map((stat) => (
          <div key={stat.id} className="min-w-0 p-3 sm:p-4">
            <dt className="text-sm text-muted">{stat.label}</dt>
            <dd className="whitespace-nowrap font-display text-2xl font-extrabold leading-tight sm:text-3xl" data-testid={`summary-${stat.id}`}>
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      {prs && prs.length > 0 && (
        <section aria-labelledby="summary-prs">
          <h2 id="summary-prs" className="text-lg font-bold">
            {t("summary.prs")}
          </h2>
          <ul className="mt-2 flex flex-col gap-2" data-testid="pr-list">
            {prs.map(({ pr, set }, i) => (
              <li key={`${pr.exerciseId}-${pr.kind}`} className={cn("flex items-center gap-3 rounded-xl border border-border bg-surface p-3 motion-safe:animate-pop-in")} style={{ animationDelay: `${i * 80}ms`, animationFillMode: "backwards" }}>
                <Trophy className="size-6 shrink-0 text-accent-graphic" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{name(pr.exerciseId)}</span>
                  <span className="block text-sm text-muted">{reasonText(pr.reason)}</span>
                </span>
                <SetValue set={set} unit={unit} className="shrink-0 font-display text-xl font-extrabold" />
                {pr.estimated && <Tag tone="neutral">{t("summary.estimated")}</Tag>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {circuitTimes.length > 0 && (
        <section aria-labelledby="summary-circuit">
          <h2 id="summary-circuit" className="text-lg font-bold">
            {t("workout.circuit.times")}
          </h2>
          <ol className="mt-2 flex flex-wrap gap-2" data-testid="summary-circuit-times">
            {circuitTimes.map((s, i) => (
              <li key={s.id} className="flex items-baseline gap-2 rounded-lg bg-sunken px-3 py-2">
                <Num value={i + 1} className="text-xs text-muted" />
                <bdi dir="ltr" data-num="" className="font-display text-lg font-bold">
                  {formatClock(s.durationSec ?? 0)}
                </bdi>
              </li>
            ))}
          </ol>
        </section>
      )}

      {steps.length > 0 && (
        <section aria-labelledby="summary-steps">
          <h2 id="summary-steps" className="text-lg font-bold">
            {t("summary.steps")}
          </h2>
          <ul className="mt-2 divide-y divide-border" data-testid="summary-steps">
            {steps.map((s) => {
              const complete = doneSteps.includes(s);
              const isSkipped = skipped.includes(s);
              const firstItem = s.items[0];
              const itemSets = sets.filter((x) => x.itemId === firstItem.id && x.kind === "work");
              return (
                <li key={s.id} className="flex items-center gap-3 py-2.5" data-status={complete ? "done" : isSkipped ? "skipped" : "partial"}>
                  {complete ? <Check className="size-5 shrink-0 text-success" strokeWidth={3} aria-hidden="true" /> : <CircleDashed className="size-5 shrink-0 text-muted" aria-hidden="true" />}
                  <span className={cn("min-w-0 flex-1", isSkipped && "text-muted")}>
                    <span className="block font-medium">{stepLabel(s)}</span>
                    {s.kind === "straight" && itemSets.length > 0 && (
                      <span className="flex flex-wrap gap-x-3 text-sm text-muted">
                        {itemSets.map((x) => (
                          <SetValue key={x.id} set={x} unit={unit} />
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-sm text-muted">{complete ? t("summary.step.done") : isSkipped ? t("summary.step.skipped") : t("summary.step.partial")}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t("summary.note")}</span>
        <textarea
          value={noteValue}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => void saveNote()}
          rows={3}
          maxLength={2000}
          placeholder={t("summary.note.placeholder")}
          data-testid="summary-note"
          className="min-h-24 w-full rounded-md border border-border-strong bg-surface px-4 py-3 text-base text-fg placeholder:text-subtle hover:border-fg"
        />
      </label>

      <div className="flex flex-col gap-2 sm:flex-row">
        <ButtonLink href="/" size="xl" fullWidth iconStart={<CalendarCheck />} data-testid="summary-home">
          {t("summary.home")}
        </ButtonLink>
        {isRouteReady("history") && (
          <ButtonLink href={`/history/session?id=${session.id}`} variant="secondary" size="xl" fullWidth data-testid="summary-history">
            {t("summary.openHistory")}
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
