"use client";

import { CalendarCheck, Check } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { isRouteReady } from "@/components/shell/nav";
import { Button, ButtonLink, Surface, useToast } from "@/components/ui";
import { useText } from "@/components/workout/shared";
import type { ISODate, Program } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { currentWeek, getBuiltinPrograms, weekPlan } from "@/lib/programs";
import { dateForDisplay } from "@/lib/workout/dates";
import { activateProgram } from "@/lib/workout/program-state";
import { StartDatePicker } from "./start-date";

/** أول تشغيل: لا برنامج نشط. نعرض البرنامج المتاح فعلًا ونسأل متى يبدأ. لا أرقام وهمية. */
export function FirstRun({ userId, today }: { userId: string; today: ISODate }) {
  const { t, tn, date } = useT();
  const text = useText();
  const toast = useToast();
  const programs = useMemo(() => getBuiltinPrograms(), []);
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [startedOn, setStartedOn] = useState<ISODate>(today);
  const [busy, setBusy] = useState(false);
  const program: Program | undefined = programs.find((p) => p.id === programId);

  const preview = useMemo(() => {
    if (!program) return null;
    const now = currentWeek(startedOn, today, program.weeks);
    return { now, plan: weekPlan(program, 1, startedOn) };
  }, [program, startedOn, today]);

  const start = async () => {
    if (!program || busy) return;
    setBusy(true);
    try {
      await activateProgram(userId, program, startedOn);
    } catch {
      toast.show({ tone: "danger", message: t("firstRun.error") });
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl" data-testid="first-run">
      <PageHeader title={t("firstRun.title")}>
        <p className="mt-1 text-muted">{t("firstRun.body")}</p>
      </PageHeader>

      <ul className="flex flex-col gap-3" aria-label={t("firstRun.programs")}>
        {programs.map((p) => {
          const selected = p.id === programId;
          return (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={selected}
                data-testid={`program-${p.id}`}
                onClick={() => setProgramId(p.id)}
                className={`flex w-full items-start gap-4 rounded-2xl border p-5 text-start transition-ui active:scale-[0.99] ${selected ? "border-fg bg-surface shadow-e1" : "border-border bg-surface hover:bg-sunken"}`}
              >
                <span className={`mt-1 flex size-7 shrink-0 items-center justify-center rounded-full border ${selected ? "border-fg bg-fg text-bg" : "border-border-strong"}`} aria-hidden="true">
                  {selected && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-xl font-bold">{text(p.title)}</span>
                  <span className="mt-0.5 block text-muted">{text(p.summary)}</span>
                  <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span>{t("firstRun.weeks", { n: p.weeks })}</span>
                    <span>{t("firstRun.daysPerWeek", { n: p.daysPerWeek })}</span>
                    <span>{tn("count.exercises", new Set(p.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)))).size)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <Surface as="section" tone="flat" padding="md" className="mt-4 rounded-2xl" aria-labelledby="start-when">
        <h2 id="start-when" className="text-lg font-bold">
          {t("firstRun.when")}
        </h2>
        <div className="mt-3">
          <StartDatePicker today={today} value={startedOn} onChange={setStartedOn} />
        </div>

        {preview && (
          <div className="mt-4">
            <h3 className="text-sm font-medium text-muted">{t("firstRun.preview")}</h3>
            <ol className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2" data-testid="week-preview">
              {preview.plan.days.map((d) => (
                <li key={d.date} className="flex items-baseline justify-between gap-3 border-b border-border py-1.5">
                  <span className="text-muted">
                    {date(dateForDisplay(d.date), { weekday: "long", timeZone: "UTC" })} <Num value={dateForDisplay(d.date).getUTCDate()} className="text-sm" />
                  </span>
                  <span className={d.day ? "font-medium" : "text-muted"}>{d.day ? text(d.day.shortName ?? d.day.name) : t("today.day.rest")}</span>
                </li>
              ))}
            </ol>
            {preview.now.status === "active" && preview.now.week > 1 && <p className="mt-2 text-sm text-muted">{t("firstRun.resumeWeek", { week: preview.now.week })}</p>}
          </div>
        )}
      </Surface>

      <div className="mt-5 flex flex-col gap-2 sm:max-w-md">
        <Button size="xl" fullWidth loading={busy} iconStart={<CalendarCheck />} onClick={start} disabled={!program} data-testid="start-program">
          {busy ? t("action.saving") : t("firstRun.start")}
        </Button>
        {isRouteReady("program") && (
          <ButtonLink href="/program" variant="ghost" size="md">
            {t("firstRun.viewProgram")}
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
