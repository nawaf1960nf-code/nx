"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { isRouteReady } from "@/components/shell/nav";
import { IconButton, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { ProgramDay, UserProgram } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { useUserId } from "@/lib/session/user";
import { ADHOC_START_HREF, savePendingDay } from "@/lib/workout/adhoc";
import { dayItems, isAdhocProgram } from "./day-utils";

/** «تماريني المحفوظة»: تمارين اليوم الواحد المبنية من شاشة الجسم، من القاعدة المحلية. */
export function SavedWorkouts({ onOpen }: { onOpen: (record: UserProgram, day: ProgramDay) => void }) {
  const { t, tn, pick } = useT();
  const toast = useToast();
  const router = useRouter();
  const userId = useUserId();
  const records = useLiveQuery(
    async () => (await getRepo().listRecords("userPrograms", userId)).filter(isAdhocProgram).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [userId],
    undefined,
  );
  if (!records || records.length === 0) return null;
  const canStart = isRouteReady("workout");

  const remove = async (record: UserProgram) => {
    await getRepo().softDelete("userPrograms", record.id);
    toast.show({ message: t("saved.deleted"), action: { label: t("action.undo"), onClick: () => void getRepo().undoDelete("userPrograms", record.id) } });
  };
  const start = async (day: ProgramDay) => {
    await savePendingDay(day);
    router.push(ADHOC_START_HREF);
  };

  return (
    <section aria-labelledby="saved-title" data-testid="saved-workouts">
      <h2 id="saved-title" className="mb-1 font-display text-lg font-bold">
        {t("saved.title")}
      </h2>
      <ul className="divide-y divide-border">
        {records.map((record) => {
          const day = record.program.days[0];
          const name = pick(day.name);
          return (
            <li key={record.id} className="flex items-center gap-1" data-testid="saved-workout">
              <button
                type="button"
                onClick={() => onOpen(record, day)}
                aria-label={t("saved.open", { name })}
                className="flex min-h-touch-lg min-w-0 flex-1 flex-col justify-center rounded-md px-1 py-2 text-start transition-ui hover:bg-sunken active:bg-border"
              >
                <span className="truncate font-display font-bold">{name}</span>
                <span className="text-sm text-muted">
                  {tn("count.exercises", dayItems(day).length)}، {tn("count.minutes", day.estMinutes)}
                </span>
              </button>
              {canStart && <IconButton label={t("saved.start")} icon={<Play />} onClick={() => void start(day)} />}
              <IconButton label={t("saved.delete", { name })} icon={<Trash2 />} onClick={() => void remove(record)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
