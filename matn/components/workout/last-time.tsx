"use client";

import { History } from "lucide-react";
import type { Performance } from "@/lib/db";
import type { Unit } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { SetValue } from "./shared";

/** «آخر مرة»: مجموعات آخر جلسة لنفس التمرين (ونفس النادي للأجهزة) ثم آخر 5 جلسات. */
export function LastTime({ performances, unit, machineBound }: { performances: Performance[] | undefined; unit: Unit; machineBound: boolean }) {
  const { t, date } = useT();
  if (performances === undefined) return null;
  const last = performances[0];
  return (
    <section aria-labelledby="last-time" data-testid="last-time">
      <h2 id="last-time" className="flex items-center gap-2 text-lg font-bold">
        <History className="size-5 text-muted" aria-hidden="true" />
        {t("workout.last.title")}
      </h2>
      {!last ? (
        <p className="mt-1 text-muted" data-testid="last-none">
          {t("workout.last.none")}
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-sm text-muted">
            {date(new Date(last.performedAt), { weekday: "long", day: "numeric", month: "long" })}
            {machineBound && <> · {t("workout.last.sameGym")}</>}
          </p>
          <ol className="mt-2 flex flex-wrap gap-2" data-testid="last-sets">
            {last.sets
              .filter((s) => s.kind === "work")
              .map((set, i) => (
                <li key={set.id} className="flex items-baseline gap-2 rounded-lg bg-sunken px-3 py-2">
                  <Num value={i + 1} className="text-xs text-muted" />
                  <SetValue set={set} unit={unit} className="font-display text-lg font-bold" />
                  {set.rir !== null && <span className="text-xs text-muted">{t("workout.rirShort", { n: set.rir })}</span>}
                </li>
              ))}
          </ol>
          {performances.length > 1 && (
            <>
              <h3 className="mt-4 font-sans text-sm font-bold text-muted">{t("workout.last.sessions", { n: performances.length })}</h3>
              <ol className="mt-1 divide-y divide-border" data-testid="last-sessions">
                {performances.map((p) => (
                  <li key={p.sessionId} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="text-muted">{date(new Date(p.performedAt), { day: "numeric", month: "short" })}</span>
                    <span className="flex items-baseline gap-2">
                      {p.top && <SetValue set={p.top} unit={unit} className="font-display font-bold" />}
                      <span className="text-xs text-muted">{t("workout.last.setsCount", { n: p.sets.filter((s) => s.kind === "work").length })}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </section>
  );
}
