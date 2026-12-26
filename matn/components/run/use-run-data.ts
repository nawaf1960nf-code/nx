"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { getRepo } from "@/lib/db";
import type { FitnessTest, ISODate, Unit } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { aerobicDayOf, cardioEntries, distanceUnitFor, formatPace, fromMeters, paceSecPerUnit, runTestDue, speedPerHour, type AerobicDay, type CardioEntry, type DistanceUnit } from "@/lib/run";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { localDate } from "@/lib/workout/dates";
import { planFor, useActiveProgram, useToday } from "@/lib/workout/program-state";

export const toLocalDate = (at: string): ISODate => localDate(new Date(at));

export interface RunData {
  userId: string;
  today: ISODate;
  unit: Unit;
  distanceUnit: DistanceUnit;
  entries: CardioEntry[];
  tests: FitnessTest[];
  aerobic: AerobicDay | null;
  testDue: boolean;
}

/** undefined أثناء التحميل. كل شيء مشتق من السجلات المحلية الحقيقية. */
export function useRunData(): RunData | undefined {
  const userId = useUserId();
  const today = useToday();
  const unit = useUnit();
  const active = useActiveProgram(userId);
  const raw = useLiveQuery(
    async () => {
      const repo = getRepo();
      const [sessions, sets, tests] = await Promise.all([repo.listRecords("sessions", userId), repo.listRecords("sets", userId), repo.listRecords("fitnessTests", userId)]);
      return { sessions, sets, tests };
    },
    [userId],
    undefined,
  );
  return useMemo(() => {
    if (!raw || !today || active === undefined) return undefined;
    const plan = active ? planFor(active, today).plan : null;
    return {
      userId,
      today,
      unit,
      distanceUnit: distanceUnitFor(unit),
      entries: cardioEntries(raw.sessions, raw.sets, raw.tests, toLocalDate),
      tests: raw.tests,
      aerobic: plan && active && !plan.finished ? aerobicDayOf(plan, active.program.id, raw.sessions) : null,
      testDue: plan !== null && !plan.finished && runTestDue(plan),
    };
  }, [raw, today, active, userId, unit]);
}

export interface RunFmt {
  unitLabel: string;
  /** «5.2» بوحدة المستخدم. */
  distance: (meters: number) => string;
  /** «5:30» لكل وحدة مسافة، أو null. */
  pace: (meters: number, seconds: number) => string | null;
  /** «10.9» وحدة/ساعة، أو null. */
  speed: (meters: number, seconds: number) => string | null;
}

export function useRunFmt(distanceUnit: DistanceUnit): RunFmt {
  const { t, num } = useT();
  return useMemo(
    () => ({
      unitLabel: t(distanceUnit === "km" ? "run.unit.km" : "run.unit.mi"),
      distance: (m) => num(fromMeters(m, distanceUnit), { maxFraction: 2 }),
      pace: (m, s) => {
        const p = paceSecPerUnit(m, s, distanceUnit);
        return p === null ? null : formatPace(p);
      },
      speed: (m, s) => {
        const v = speedPerHour(m, s, distanceUnit);
        return v === null ? null : num(v, { maxFraction: 1, minFraction: 1 });
      },
    }),
    [t, num, distanceUnit],
  );
}
