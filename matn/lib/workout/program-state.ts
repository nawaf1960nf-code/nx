"use client";

/**
 * البرنامج النشط للمستخدم وسجلات اليوم: قراءات حية من القاعدة المحلية عبر lib/db.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useSyncExternalStore } from "react";
import { getRepo } from "@/lib/db";
import type { ISODate, Program, Readiness, ReadinessLog, UserProgram, WorkoutSession } from "@/lib/domain/types";
import { currentWeek, getProgram, weekPlan, type CurrentWeek, type WeekPlan } from "@/lib/programs";
import { isUsableProgram } from "@/lib/programs/stored-schema";
import { localDate } from "./dates";

export interface ActiveProgram {
  record: UserProgram;
  program: Program;
}

/** النسخة المضمّنة الحالية إن وُجدت (تصل تحديثات التطبيق)، وإلا النسخة المحفوظة مع السجل. */
export function programOf(record: UserProgram): Program {
  return getProgram(record.program.id) ?? record.program;
}

/**
 * هل برنامج هذا السجل صالح للعرض؟ (D-01) السجل قد يصل من ملف مستورد أو من جهاز آخر عبر المزامنة،
 * والشاشات تمشي على أيامه وبنوده مباشرة: سجل بشكل خاطئ يُتجاهل هنا مرة واحدة بدل أن ترمي كل شاشة.
 */
export function isUsableProgramRecord(record: UserProgram): boolean {
  const program: unknown = record.program;
  if (program === null || typeof program !== "object") return false;
  const id = (program as { id?: unknown }).id;
  // برنامج مضمّن: تُعرض نسخة التطبيق لا النسخة المحفوظة.
  if (typeof id === "string" && getProgram(id)) return true;
  return isUsableProgram(program);
}

interface ActivePick {
  active: UserProgram | null;
  /** سجلات نشطة ببرنامج غير صالح: تُتجاهل وتُعرض عنها رسالة. */
  invalid: UserProgram[];
}

function pickActive(records: readonly UserProgram[]): ActivePick {
  const started = records.filter((r) => r.active && r.startedOn).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const usable = started.filter(isUsableProgramRecord);
  return { active: usable[0] ?? null, invalid: started.filter((r) => !usable.includes(r)) };
}

/** undefined أثناء التحميل، null إذا لم يُختر برنامج (أو كان المختار غير صالح: انظر useInvalidActivePrograms). */
export function useActiveProgram(userId: string): ActiveProgram | null | undefined {
  const records = useLiveQuery(() => getRepo().listRecords("userPrograms", userId), [userId], undefined);
  return useMemo(() => {
    if (records === undefined) return undefined;
    const { active } = pickActive(records);
    return active ? { record: active, program: programOf(active) } : null;
  }, [records]);
}

/** السجلات النشطة التي تجاهلناها لأن برنامجها غير صالح. فارغة في الوضع الطبيعي. */
export function useInvalidActivePrograms(userId: string): UserProgram[] {
  const records = useLiveQuery(() => getRepo().listRecords("userPrograms", userId), [userId], undefined);
  return useMemo(() => (records === undefined ? [] : pickActive(records).invalid), [records]);
}

export async function getActiveProgram(userId: string): Promise<ActiveProgram | null> {
  const { active } = pickActive(await getRepo().listRecords("userPrograms", userId));
  return active ? { record: active, program: programOf(active) } : null;
}

/** يفعّل برنامجًا من تاريخ بداية. أي برنامج نشط سابق يُعطَّل (لا يُحذف). */
export async function activateProgram(userId: string, program: Program, startedOn: ISODate): Promise<UserProgram> {
  const repo = getRepo();
  const existing = await repo.listRecords("userPrograms", userId);
  for (const r of existing) if (r.active) await repo.updateRecord("userPrograms", r.id, { active: false });
  // نسخة عادية قابلة للتخزين (البرنامج المضمّن مجمّد).
  const copy = JSON.parse(JSON.stringify(program)) as Program;
  return repo.createRecord("userPrograms", userId, { program: copy, active: true, startedOn, weekOrder: null });
}

export async function changeStartDate(recordId: string, startedOn: ISODate): Promise<void> {
  await getRepo().updateRecord("userPrograms", recordId, { startedOn });
}

function subscribeDay(notify: () => void): () => void {
  document.addEventListener("visibilitychange", notify);
  const id = window.setInterval(notify, 60_000);
  return () => {
    document.removeEventListener("visibilitychange", notify);
    window.clearInterval(id);
  };
}
const clientDay = (): ISODate | null => localDate();
const serverDay = (): ISODate | null => null;

/** تاريخ اليوم المحلي، ويتحدث عند الرجوع للتطبيق بعد منتصف الليل. null قبل أن تعمل الصفحة في المتصفح. */
export function useToday(): ISODate | null {
  return useSyncExternalStore(subscribeDay, clientDay, serverDay);
}

export interface TodayPlan {
  now: CurrentWeek;
  plan: WeekPlan;
}

export function planFor(active: ActiveProgram, today: ISODate): TodayPlan {
  const startedOn = active.record.startedOn as ISODate;
  const now = currentWeek(startedOn, today, active.program.weeks);
  const plan = weekPlan(active.program, now.week, startedOn, active.record.weekOrder);
  return { now, plan };
}

export function useSessions(userId: string): WorkoutSession[] | undefined {
  return useLiveQuery(() => getRepo().listRecords("sessions", userId), [userId], undefined);
}

export function useReadinessLog(userId: string, date: ISODate): ReadinessLog | null | undefined {
  const rows = useLiveQuery(() => getRepo().listRecords("readinessLogs", userId), [userId], undefined);
  return useMemo(() => {
    if (rows === undefined) return undefined;
    return rows.filter((r) => r.date === date).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0] ?? null;
  }, [rows, date]);
}

/** يحفظ جاهزية اليوم: سجل واحد لكل يوم (يُعدَّل إن وُجد). */
export async function saveReadiness(userId: string, date: ISODate, readiness: Readiness, existingId?: string): Promise<void> {
  const repo = getRepo();
  if (existingId) await repo.updateRecord("readinessLogs", existingId, { readiness });
  else await repo.createRecord("readinessLogs", userId, { date, readiness, sessionId: null });
}

export type DayStatus = "done" | "missed" | "today" | "upcoming" | "rest";

/** حالة كل خانة في شريط الأسبوع من الجلسات المنتهية فعلًا. */
export function dayStatuses(plan: WeekPlan, today: ISODate, sessions: readonly WorkoutSession[]): DayStatus[] {
  const done = sessions.filter((s) => s.status === "done" && s.deletedAt === null);
  return plan.days.map((d) => {
    const finished = done.some(
      (s) => (s.dayId === d.dayId && d.dayId !== null && s.weekIndex === plan.week) || localDate(new Date(s.startedAt)) === d.date,
    );
    if (finished) return "done";
    if (d.day === null) return "rest";
    if (d.date === today) return "today";
    return d.date < today ? "missed" : "upcoming";
  });
}
