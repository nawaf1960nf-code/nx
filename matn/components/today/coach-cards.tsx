"use client";

import { Award, CalendarRange, Flame, MessageCircle, MoonStar, Plane, Repeat, Timer, Utensils } from "lucide-react";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ReasonLine } from "@/components/coach/reason";
import { ButtonLink, Sheet, Tag, cn } from "@/components/ui";
import { useText } from "@/components/workout/shared";
import { buildBadges, type WeekNudge } from "@/lib/coach/motivation";
import { getRepo } from "@/lib/db";
import type { WorkoutSession } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import type { ModeNote } from "@/lib/modes/apply";
import { minutesToClock } from "@/lib/modes/state";
import { localDate } from "@/lib/workout/dates";

const toLocalDate = (at: string) => localDate(new Date(at));

/** تعديلات الأوضاع على تمرين اليوم، كل واحد بسببه. لا يظهر إذا لا وضع فعّال. */
export function ModesCard({ notes }: { notes: readonly ModeNote[] }) {
  const { t } = useT();
  const text = useText();
  if (notes.length === 0) return null;
  return (
    <section aria-labelledby="modes-card" className="rounded-xl border border-border bg-surface p-4" data-testid="modes-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="modes-card" className="font-sans text-base font-bold">
          {t("modes.today.title")}
        </h2>
        <ButtonLink href="/coach/modes" variant="ghost" size="md" data-testid="modes-manage">
          {t("modes.today.manage")}
        </ButtonLink>
      </div>
      <ul className="mt-1 flex flex-col gap-3">
        {notes.map((note) => {
          if (note.mode === "ramadan") {
            return (
              <li key="ramadan" data-mode="ramadan">
                <Tag tone="info" icon={<MoonStar />}>
                  {t("modes.active.ramadan")}
                </Tag>
                <ReasonLine reason={note.reason} className="mt-1 text-sm text-muted" />
                {note.startMin !== null && (
                  <p className="text-sm text-muted">
                    {t("modes.ramadan.start", { time: minutesToClock(note.startMin) })}
                  </p>
                )}
                {note.droppedIntervals > 0 && <p className="text-sm text-muted">{t("coach.a.mode.ramadanIntervals")}</p>}
              </li>
            );
          }
          if (note.mode === "travel") {
            const swapped = note.swaps.filter((s) => s.to !== null).length;
            return (
              <li key="travel" data-mode="travel">
                <Tag tone="info" icon={<Plane />}>
                  {t("modes.active.travel")}
                </Tag>
                <p className="mt-1 text-sm text-muted">
                  {note.swaps.length === 0
                    ? t("modes.travel.none")
                    : t(note.kit === "dumbbell" ? "coach.a.mode.travelDumbbell" : "coach.a.mode.travelBodyweight", { swapped, removed: note.swaps.length - swapped })}
                </p>
              </li>
            );
          }
          if (note.mode === "short") {
            return (
              <li key="short" data-mode="short">
                <Tag tone="info" icon={<Timer />}>
                  {t("modes.active.short")}
                </Tag>
                <p className="mt-1 text-sm text-muted">
                  {note.cutSets === 0 && note.removed === 0
                    ? t("modes.short.same")
                    : t(note.fits ? "coach.a.mode.short" : "coach.a.mode.shortOver", { max: note.maxMinutes, minutes: note.minutes, cut: note.cutSets, removed: note.removed })}
                </p>
              </li>
            );
          }
          return (
            <li key="swap" data-mode="swap">
              <Tag tone="neutral" icon={<Repeat />}>
                {t("modes.active.swap")}
              </Tag>
              {note.applied.map((s) => (
                <p key={s.itemId} className="mt-1 text-sm text-muted">
                  {t("modes.travel.swap", { to: text(s.to), from: text(s.from) })}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const BADGE_KEY = (id: string) => `badge.${id}` as MessageKey;

function BadgesSheet({ open, onClose, userId, sessions, nudge }: { open: boolean; onClose: () => void; userId: string; sessions: readonly WorkoutSession[]; nudge: WeekNudge | null }) {
  const { t } = useT();
  // المجموعات والاختبارات تُقرأ فقط عند فتح الورقة (شاشة اليوم لا تحمّل كل السجل).
  const sets = useLiveQuery(() => (open ? getRepo().listRecords("sets", userId) : Promise.resolve(null)), [open, userId], null);
  const tests = useLiveQuery(() => (open ? getRepo().listRecords("fitnessTests", userId) : Promise.resolve(null)), [open, userId], null);
  const badges = useMemo(() => (sets && tests ? buildBadges({ sessions, sets, tests, streak: nudge?.streak ?? null, toLocalDate }) : null), [sets, tests, sessions, nudge]);
  return (
    <Sheet open={open} onClose={onClose} title={t("nudge.badges")} description={t("nudge.badges.note")}>
      {badges && (
        <div data-testid="badges" data-earned={badges.earned}>
          <p className="text-sm text-muted">
            {badges.earned === 0 ? t("nudge.badges.empty") : t("nudge.badges.count", { earned: badges.earned, total: badges.total })}
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {badges.list.map((b) => (
              <li
                key={b.id}
                data-badge={b.id}
                data-earned={b.earned}
                className={cn("flex min-h-touch items-center gap-2 rounded-lg border px-3 py-2 text-sm", b.earned ? "border-border-strong bg-surface font-bold" : "border-dashed border-border text-subtle")}
              >
                <Award className={cn("size-5 shrink-0", b.earned ? "text-accent-graphic" : "text-subtle")} aria-hidden="true" />
                <span className="min-w-0">
                  {t(BADGE_KEY(b.id))}
                  <span className="sr-only">: {t(b.earned ? "badge.earned" : "badge.locked")}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

/** تقدم الأسبوع وسلسلة الالتزام من الجلسات المسجلة فعلًا. لا يظهر قبل أول تمرين. */
export function NudgeCard({ nudge, userId, sessions }: { nudge: WeekNudge | null; userId: string; sessions: readonly WorkoutSession[] }) {
  const { t, tn } = useT();
  const [open, setOpen] = useState(false);
  if (!nudge || nudge.totalDays === 0) return null;
  const dots = Array.from({ length: nudge.planned }, (_, i) => i < nudge.done);
  return (
    <section aria-labelledby="nudge-card" className="rounded-xl bg-sunken p-4" data-testid="nudge-card" data-done={nudge.done} data-planned={nudge.planned} data-streak={nudge.streak.current}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id="nudge-card" className="font-sans text-sm font-medium text-muted">
            {t("nudge.title")}
          </h2>
          <p className="font-display text-lg font-bold">
            {t("nudge.week.progress", { done: nudge.done, planned: nudge.planned })}
          </p>
        </div>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {dots.map((filled, i) => (
            <span key={i} className={cn("size-3 rounded-full", filled ? "bg-success" : "border border-border-strong")} />
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-muted" data-testid="nudge-line">
        {nudge.remaining === 0 ? t("nudge.week.done", { done: nudge.done, planned: nudge.planned }) : tn("nudge.week.left", nudge.remaining)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {nudge.streak.current > 0 && (
          <Tag tone="accent" icon={<Flame />}>
            <span data-testid="nudge-streak">{tn("nudge.streak", nudge.streak.current)}</span>
          </Tag>
        )}
        {nudge.keepStreakToday && <span className="text-sm text-muted">{t("nudge.streak.keep")}</span>}
        <button type="button" onClick={() => setOpen(true)} className="ms-auto flex min-h-touch items-center gap-2 rounded-md px-2 font-medium underline decoration-border-strong underline-offset-4 hover:decoration-fg" data-testid="badges-open">
          <Award className="size-5 shrink-0" aria-hidden="true" />
          {t("nudge.badges")}
        </button>
      </div>
      <BadgesSheet open={open} onClose={() => setOpen(false)} userId={userId} sessions={sessions} nudge={nudge} />
    </section>
  );
}

/** روابط أدوات المدرب من شاشة اليوم (على الجوال لا مكان لها في الشريط السفلي). */
export function CoachLinks() {
  const { t } = useT();
  return (
    <>
      <ButtonLink href="/coach" variant="secondary" size="md" iconStart={<MessageCircle />} data-testid="coach-link">
        {t("nav.coach")}
      </ButtonLink>
      <ButtonLink href="/calendar" variant="secondary" size="md" iconStart={<CalendarRange />} data-testid="calendar-link">
        {t("calendar.title")}
      </ButtonLink>
      <ButtonLink href="/nutrition" variant="secondary" size="md" iconStart={<Utensils />} data-testid="nutrition-link">
        {t("nutrition.title")}
      </ButtonLink>
    </>
  );
}
