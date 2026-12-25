"use client";

import { ChevronDown, ChevronLeft, ChevronRight, CircleHelp, History, Lightbulb, Repeat, StretchHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { isRouteReady } from "@/components/shell/nav";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink, IconButton, Skeleton, SkeletonGroup, Tabs, Tag } from "@/components/ui";
import { restText, targetText, useText } from "@/components/workout/shared";
import type { Program } from "@/lib/domain/types";
import { Ltr, Num, useT } from "@/lib/i18n/react";
import { OWNER_PROGRAM_ID, getProgram, phaseForWeek, resolveDay, type ResolvedBlock, type ResolvedDay, type ResolvedItem } from "@/lib/programs";
import { useUserId } from "@/lib/session/user";
import { planFor, useActiveProgram, useToday } from "@/lib/workout/program-state";
import { ProgramSwitcher } from "./program-switcher";

function ItemRow({ item, block }: { item: ResolvedItem; block: ResolvedBlock }) {
  const { t } = useT();
  const text = useText();
  const timed = block.type === "interval" && block.workSec !== undefined && block.workSec > 0;
  const count = block.type === "circuit" || timed ? (block.rounds ?? item.sets) : item.sets;
  const unit = item.setUnit === "rounds" || block.type === "circuit" || timed ? t("program.unit.rounds") : item.setUnit === "times" ? t("program.unit.times") : t("program.unit.sets");
  const rest = block.type === "circuit" ? null : timed ? restText(t, block.restSec ?? item.restSec) : item.restSec > 0 || block.restSec ? restText(t, item.restSec || block.restSec || 0, item.restRangeSec) : null;
  const rir = item.rirRange ? t("workout.rirRange", { min: item.rirRange.min, max: item.rirRange.max }) : item.rir !== undefined ? t("workout.rirTarget", { n: item.rir }) : null;
  return (
    <li className="py-3" data-testid={`program-item-${item.id}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h4 className="font-sans text-base font-bold">
          {text(item.name) || item.exerciseId}
          {item.name?.en && (
            <span className="ms-2 text-sm font-normal text-muted">
              <Ltr>{item.name.en}</Ltr>
            </span>
          )}
        </h4>
        <p className="font-display font-bold" data-testid="program-item-dose">
          <bdi>
            {count} {unit} × {timed ? t("workout.target.sec", { n: block.workSec ?? 0 }) : targetText(t, item.target)}
          </bdi>
        </p>
      </div>
      <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted">
        {item.kindLabel && <span>{text(item.kindLabel)}</span>}
        {rest && <span>{t("workout.restShort", { rest })}</span>}
        {rir && <span>{rir}</span>}
        {item.noFailure && <span>{t("workout.noFailure")}</span>}
        {item.lastSetNearFailure && <span>{t("workout.lastSetNearFailure")}</span>}
        {item.baseSets !== item.sets && <span>{t("program.baseSets", { n: item.baseSets })}</span>}
        {item.warmupSets && <span>{t("program.warmupSets")}</span>}
      </p>
      {item.cue && (
        <p className="mt-1.5 flex gap-2" dir="auto">
          <Lightbulb className="mt-1 size-4 shrink-0 text-accent-graphic" aria-hidden="true" />
          <span>{text(item.cue)}</span>
        </p>
      )}
      {item.note && (
        <p className="mt-1 text-sm text-muted" dir="auto">
          {text(item.note)}
        </p>
      )}
      {item.supersetNote && (
        <p className="mt-1 text-sm text-muted" dir="auto">
          {text(item.supersetNote)}
        </p>
      )}
      {(item.alternatives?.length ?? 0) > 0 && (
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-sm">
          <Repeat className="size-4 shrink-0 self-center text-muted" aria-hidden="true" />
          <span className="text-muted">{t("program.alternative")}</span>
          {item.alternatives?.map((a) => (
            <span key={a.exerciseId} className="font-medium">
              {text(a.name)}
              {a.name.en && (
                <span className="ms-1.5 font-normal text-muted">
                  <Ltr>{a.name.en}</Ltr>
                </span>
              )}
            </span>
          ))}
        </p>
      )}
      {item.variants?.map((v) => (
        <div key={v.id} className="mt-1.5 rounded-lg bg-sunken p-2.5 text-sm" data-testid="program-variant">
          <p className="font-medium">
            {t("program.barbell", { week: v.fromWeek })} {text(v.name)}
            {v.name.en && (
              <span className="ms-1.5 font-normal text-muted">
                <Ltr>{v.name.en}</Ltr>
              </span>
            )}
          </p>
          <p className="text-muted" dir="auto">
            {text(v.cue)}
          </p>
        </div>
      ))}
    </li>
  );
}

function DayCard({ day, index, defaultOpen }: { day: ResolvedDay; index: number; defaultOpen: boolean }) {
  const { t } = useT();
  const text = useText();
  const sectionOf = new Map<string, { name: string; note: string }>();
  for (const s of day.sections ?? []) for (const id of s.blockIds) sectionOf.set(id, { name: text(s.name), note: text(s.note) });
  const groups: { name: string; note: string; blocks: ResolvedBlock[] }[] = [];
  for (const block of day.blocks) {
    const section = sectionOf.get(block.id) ?? { name: "", note: "" };
    const last = groups[groups.length - 1];
    if (last && last.name === section.name) last.blocks.push(block);
    else groups.push({ ...section, blocks: [block] });
  }
  return (
    <details className="group rounded-2xl border border-border bg-surface" open={defaultOpen} data-testid={`program-day-${day.id}`}>
      <summary className="flex min-h-touch-lg cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sunken font-display font-bold">
          <Num value={index + 1} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold leading-snug">{text(day.name)}</span>
          <span className="block text-sm text-muted">{day.durationText ? text(day.durationText) : t("program.minutes", { n: day.estMinutes })}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-muted transition-ui group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="border-t border-border px-4 pb-4">
        {day.intro && (
          <p className="mt-3" dir="auto">
            {text(day.intro)}
          </p>
        )}
        {day.coachNote && (
          <p className="mt-2 rounded-xl bg-sunken p-3 text-muted" dir="auto">
            {text(day.coachNote)}
          </p>
        )}
        {(day.mobility?.length ?? 0) > 0 && (
          <section className="mt-4">
            <h3 className="flex items-center gap-2 font-sans text-sm font-bold text-muted">
              <StretchHorizontal className="size-4" aria-hidden="true" />
              {t("workout.prep.mobility")}
            </h3>
            <ul className="divide-y divide-border">
              {day.mobility?.map((m) => (
                <li key={m.name.ar} className="flex items-baseline justify-between gap-3 py-2">
                  <span dir="auto">{text(m.name)}</span>
                  <span className="shrink-0 text-end text-sm text-muted" dir="auto">
                    {text(m.dose)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {groups.map((group, gi) => (
          <section key={`${group.name}-${gi}`} className="mt-4">
            {group.name && <h3 className="font-display text-lg font-bold">{group.name}</h3>}
            {group.note && (
              <p className="text-sm text-muted" dir="auto">
                {group.note}
              </p>
            )}
            {group.blocks.map((block) => (
              <div key={block.id}>
                {block.type !== "straight" && (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <Tag tone="accent">{t(block.type === "superset" ? "workout.kind.superset" : block.type === "circuit" ? "workout.kind.circuit" : "workout.kind.interval")}</Tag>
                    {block.type === "circuit" && (
                      <span className="text-muted">
                        {t("program.circuit", { rounds: block.rounds ?? 0, rest: restText(t, block.restBetweenRoundsSec ?? 0, block.restBetweenRoundsRangeSec) })}
                        {block.roundsAlternative !== undefined && <> · {t("program.roundsAlt", { n: block.roundsAlternative })}</>}
                      </span>
                    )}
                    {block.type === "superset" && block.restSec !== undefined && <span className="text-muted">{t("program.supersetRest", { rest: restText(t, block.restSec) })}</span>}
                    {block.effort?.rpe !== undefined && <span className="text-muted">{t("workout.interval.effort", { rpe: block.effort.rpe })}</span>}
                    {block.effort?.light && <span className="text-muted">{t("program.effortLight")}</span>}
                  </p>
                )}
                {block.note && (
                  <p className="mt-1 text-sm text-muted" dir="auto">
                    {text(block.note)}
                  </p>
                )}
                <ul className="divide-y divide-border">
                  {block.items.map((item) => (
                    <ItemRow key={item.id} item={item} block={block} />
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
        {day.inactiveItems.length > 0 && <p className="mt-2 text-sm text-muted">{t("program.inactive", { n: day.inactiveItems.length })}</p>}
      </div>
    </details>
  );
}

function ProgramView({ program, currentWeek, activeDayId }: { program: Program; currentWeek: number | null; activeDayId: string | null }) {
  const { t, dir } = useT();
  const text = useText();
  const [week, setWeek] = useState(currentWeek ?? 1);
  const phase = phaseForWeek(program, week);
  const days = useMemo(() => program.days.map((d) => resolveDay(program, d.id, week)).filter((d): d is ResolvedDay => d !== null), [program, week]);
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;

  const daysTab = (
    <div className="flex flex-col gap-3" data-testid="program-days">
      <div className="flex items-center gap-2 rounded-2xl bg-sunken p-2" data-testid="week-picker">
        <IconButton label={t("program.week.prev")} icon={<Prev />} variant="secondary" disabled={week <= 1} onClick={() => setWeek((w) => Math.max(1, w - 1))} data-testid="week-prev" />
        <div className="min-w-0 flex-1 text-center">
          <p className="font-display text-lg font-bold" data-testid="program-week">
            {t("today.week", { week, total: program.weeks })}
            {week === currentWeek && <span className="ms-2 font-sans text-sm font-medium text-accent-ink">{t("program.week.current")}</span>}
          </p>
          <p className="text-sm text-muted">{phase ? text(phase.name) : ""}</p>
        </div>
        <IconButton label={t("program.week.next")} icon={<Next />} variant="secondary" disabled={week >= program.weeks} onClick={() => setWeek((w) => Math.min(program.weeks, w + 1))} data-testid="week-next" />
      </div>
      <p className="text-sm text-muted">{t("program.week.body")}</p>
      {days.map((day, index) => (
        <DayCard key={`${day.id}-${week}`} day={day} index={index} defaultOpen={day.id === activeDayId} />
      ))}
    </div>
  );

  const phasesTab = (
    <ol className="flex flex-col gap-3" data-testid="program-phases">
      {program.phases.map((p) => {
        const current = currentWeek !== null && currentWeek >= p.weekFrom && currentWeek <= p.weekTo;
        return (
          <li key={p.id} className="rounded-2xl border border-border bg-surface p-4" data-current={current}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-xl font-bold">{text(p.name)}</h3>
              <p className="text-sm text-muted">
                {p.weeksText ? text(p.weeksText) : t("program.weeksRange", { from: p.weekFrom, to: p.weekTo })}
                {current && <Tag tone="accent" className="ms-2">{t("program.week.current")}</Tag>}
              </p>
            </div>
            <ul className="mt-2 flex flex-col gap-2">
              {(p.itemsText ?? []).map((item) => (
                <li key={item.ar} className="flex gap-3">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent-graphic" aria-hidden="true" />
                  <span dir="auto">{item.ar}</span>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );

  const tipsTab = (
    <ul className="grid gap-3 sm:grid-cols-2" data-testid="program-tips">
      {(program.tips ?? []).map((tip) => (
        <li key={tip.title.ar} className="rounded-2xl border border-border bg-surface p-4">
          <h3 className="font-display text-lg font-bold" dir="auto">
            {text(tip.title)}
          </h3>
          <p className="mt-1 text-muted" dir="auto">
            {text(tip.body)}
          </p>
        </li>
      ))}
    </ul>
  );

  const notes = program.interpretations ?? [];
  const notesTab = (
    <div data-testid="program-interpretations">
      <p className="text-muted">{t("program.interp.body")}</p>
      <ul className="mt-3 flex flex-col gap-3">
        {notes.map((n) => (
          <li key={n.id} className="rounded-2xl border border-border bg-surface p-4">
            <p className="flex gap-2" dir="auto">
              <CircleHelp className="mt-1 size-5 shrink-0 text-muted" aria-hidden="true" />
              <span>{text(n.text)}</span>
            </p>
            {n.sourceAr && (
              <p className="mt-2 border-s-2 border-border-strong ps-3 text-sm text-muted" dir="rtl" lang="ar">
                {t("program.interp.source")} «{n.sourceAr}»
              </p>
            )}
            {n.needsConfirmation && (
              <Tag tone="info" className="mt-2">
                {t("program.interp.confirm")}
              </Tag>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div data-testid="program">
      <PageHeader title={text(program.title)}>
        <p className="mt-1 text-muted">{text(program.summary)}</p>
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted">
          <span>{t("firstRun.weeks", { n: program.weeks })}</span>
          <span>{t("firstRun.daysPerWeek", { n: program.daysPerWeek })}</span>
        </p>
      </PageHeader>
      {currentWeek === null && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-info-soft p-4" data-testid="program-not-active">
          <p className="font-medium">{t("program.notActive")}</p>
          <ButtonLink href="/" size="md">
            {t("program.goStart")}
          </ButtonLink>
        </div>
      )}
      <Tabs
        label={t("program.sections")}
        items={[
          { id: "days", label: t("program.tab.days"), content: daysTab },
          { id: "phases", label: t("program.tab.phases"), content: phasesTab },
          { id: "tips", label: t("program.tab.tips"), content: tipsTab },
          ...(notes.length > 0 ? [{ id: "notes", label: t("program.tab.interp"), content: notesTab }] : []),
        ]}
      />
      {isRouteReady("history") && (
        <ButtonLink href="/history" variant="secondary" size="md" iconStart={<History />} className="mt-6">
          {t("history.title")}
        </ButtonLink>
      )}
    </div>
  );
}

/** البرنامج كاملًا كما كتبه صاحبه، مع أرقام أي أسبوع بعد قواعد مرحلته. للعرض فقط. */
export function ProgramScreen() {
  const userId = useUserId();
  const today = useToday();
  const active = useActiveProgram(userId);
  if (active === undefined || today === null) {
    return (
      <SkeletonGroup className="flex flex-col gap-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </SkeletonGroup>
    );
  }
  const program = active?.program ?? getProgram(OWNER_PROGRAM_ID);
  if (!program) return null;
  const current = active ? planFor(active, today) : null;
  const todaySlot = current && current.now.status === "active" ? current.plan.days[current.now.dayIndex] : null;
  return (
    <>
      <ProgramView key={`${program.id}-${current?.plan.week ?? 0}`} program={program} currentWeek={current ? current.plan.week : null} activeDayId={todaySlot?.dayId ?? null} />
      <ProgramSwitcher userId={userId} today={today} currentProgramId={active?.program.id} />
    </>
  );
}
