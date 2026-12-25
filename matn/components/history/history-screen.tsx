"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, History, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink, EmptyState, Skeleton, SkeletonGroup, Tabs, Tag, useToast } from "@/components/ui";
import { useExerciseNames } from "@/components/workout/names";
import { Clock, SetValue } from "@/components/workout/shared";
import { getRepo } from "@/lib/db";
import type { SetLog, WorkoutSession } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { isBlockExerciseId } from "@/lib/workout/plan";

const KEEP_DAYS = 30;

export function daysLeft(deletedAt: string, now: number = Date.now()): number {
  return Math.max(0, KEEP_DAYS - Math.floor((now - Date.parse(deletedAt)) / 86_400_000));
}

function SessionRow({ session, sets }: { session: WorkoutSession; sets: readonly SetLog[] }) {
  const { t, date, dir } = useT();
  const work = sets.filter((s) => s.kind === "work" && !isBlockExerciseId(s.exerciseId));
  const durationSec = session.endedAt ? Math.max(0, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000)) : null;
  const Arrow = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <li>
      <Link
        href={session.status === "active" ? "/workout" : `/history/session?id=${session.id}`}
        className="flex min-h-touch-lg items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-ui hover:bg-sunken active:scale-[0.99]"
        data-testid="history-session"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">{date(new Date(session.startedAt), { weekday: "long", day: "numeric", month: "long" })}</span>
          <span className="block font-display text-lg font-bold leading-snug">{session.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
            <span>{t("history.setsCount", { n: work.length })}</span>
            {durationSec !== null && <Clock seconds={durationSec} className="font-sans font-medium" />}
            {session.status === "active" && <Tag tone="accent">{t("history.status.active")}</Tag>}
            {session.status === "abandoned" && <Tag tone="neutral">{t("history.status.abandoned")}</Tag>}
            {sets.some((s) => s.isPR) && <Tag tone="success">{t("workout.pr")}</Tag>}
          </span>
        </span>
        <Arrow className="size-5 shrink-0 text-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** سجل التمارين: كل الجلسات من القاعدة المحلية، والمحذوفات مع الاسترجاع خلال 30 يومًا. */
export function HistoryScreen() {
  const userId = useUserId();
  const unit = useUnit();
  const { t, date } = useT();
  const toast = useToast();
  const { name } = useExerciseNames();
  const sessions = useLiveQuery(() => getRepo().listRecords("sessions", userId, { includeDeleted: true }), [userId], undefined);
  const sets = useLiveQuery(() => getRepo().listRecords("sets", userId, { includeDeleted: true }), [userId], undefined);

  const bySession = useMemo(() => {
    const map = new Map<string, SetLog[]>();
    for (const s of sets ?? []) {
      if (s.deletedAt !== null) continue;
      const list = map.get(s.sessionId) ?? [];
      list.push(s);
      map.set(s.sessionId, list);
    }
    return map;
  }, [sets]);

  if (sessions === undefined || sets === undefined) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </SkeletonGroup>
    );
  }

  const live = sessions.filter((s) => s.deletedAt === null).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const deletedSessions = sessions.filter((s) => s.deletedAt !== null).sort((a, b) => ((a.deletedAt ?? "") < (b.deletedAt ?? "") ? 1 : -1));
  const deletedIds = new Set(deletedSessions.map((s) => s.id));
  const titleOf = new Map(sessions.map((s) => [s.id, s.title]));
  const deletedSets = sets.filter((s) => s.deletedAt !== null && !deletedIds.has(s.sessionId)).sort((a, b) => ((a.deletedAt ?? "") < (b.deletedAt ?? "") ? 1 : -1));

  const restore = async (table: "sessions" | "sets", id: string) => {
    try {
      await getRepo().undoDelete(table, id);
      toast.show({ tone: "success", message: t("history.restored") });
    } catch {
      toast.show({ tone: "danger", message: t("history.restoreError") });
    }
  };

  const sessionsTab =
    live.length === 0 ? (
      <EmptyState icon={<History />} title={t("history.empty.title")} body={t("history.empty.body")} action={<ButtonLink href="/">{t("history.empty.action")}</ButtonLink>} />
    ) : (
      <ol className="flex flex-col gap-3" data-testid="history-list">
        {live.map((session) => (
          <SessionRow key={session.id} session={session} sets={bySession.get(session.id) ?? []} />
        ))}
      </ol>
    );

  const deletedCount = deletedSessions.length + deletedSets.length;
  const deletedTab =
    deletedCount === 0 ? (
      <p className="py-6 text-center text-muted" data-testid="deleted-empty">
        {t("history.deleted.empty")}
      </p>
    ) : (
      <div data-testid="deleted-list">
        <p className="text-sm text-muted">{t("history.deleted.body")}</p>
        <ul className="mt-3 flex flex-col gap-2">
          {deletedSessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3" data-testid="deleted-session">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{s.title}</span>
                <span className="block text-sm text-muted">
                  {date(new Date(s.startedAt), { day: "numeric", month: "long" })} · {t("history.deleted.left", { n: daysLeft(s.deletedAt ?? "") })}
                </span>
              </span>
              <Button variant="secondary" size="md" iconStart={<RotateCcw />} onClick={() => void restore("sessions", s.id)} data-testid="restore">
                {t("history.restore")}
              </Button>
            </li>
          ))}
          {deletedSets.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3" data-testid="deleted-set">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {name(s.exerciseId)} · <SetValue set={s} unit={unit} />
                </span>
                <span className="block text-sm text-muted">
                  {titleOf.get(s.sessionId) ?? ""} · {date(new Date(s.performedAt), { day: "numeric", month: "long" })} · {t("history.deleted.left", { n: daysLeft(s.deletedAt ?? "") })}
                </span>
              </span>
              <Button variant="secondary" size="md" iconStart={<RotateCcw />} onClick={() => void restore("sets", s.id)} data-testid="restore">
                {t("history.restore")}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <div data-testid="history" className="mx-auto max-w-3xl">
      <PageHeader title={t("history.title")}>
        {live.length > 0 && (
          <p className="mt-1 text-muted">
            {t("history.count", { n: live.filter((s) => s.status !== "active").length })}
          </p>
        )}
      </PageHeader>
      <Tabs
        label={t("history.title")}
        items={[
          { id: "sessions", label: t("history.tab.sessions"), content: sessionsTab },
          { id: "deleted", label: deletedCount > 0 ? t("history.tab.deletedCount", { n: deletedCount }) : t("history.tab.deleted"), content: deletedTab },
        ]}
      />
      <span className="sr-only">
        <Num value={live.length} />
      </span>
    </div>
  );
}
