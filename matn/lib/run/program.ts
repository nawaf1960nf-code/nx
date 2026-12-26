/**
 * ربط الجري ببرنامج المستخدم: اليوم الهوائي في خطة هذا الأسبوع، واختبار 3 كم إن حان وقته.
 * قراءة فقط من خطة الأسبوع المحسوبة (lib/programs)؛ لا أرقام جديدة هنا.
 */
import type { AerobicPrescription, ISODate, Localized, WorkoutSession } from "@/lib/domain/types";
import type { WeekPlan } from "@/lib/programs";

export interface AerobicDay {
  programId: string;
  dayId: string;
  date: ISODate;
  week: number;
  itemId: string;
  dayName: Localized;
  prescription: AerobicPrescription;
  /** سُجّلت جلسة منتهية لهذا اليوم في هذا الأسبوع. */
  done: boolean;
}

/** اليوم الهوائي في خطة الأسبوع (أول يوم فيه بند له وصفة هوائية)، أو null. */
export function aerobicDayOf(plan: WeekPlan, programId: string, sessions: readonly WorkoutSession[]): AerobicDay | null {
  for (const slot of plan.days) {
    if (!slot.day || !slot.dayId) continue;
    for (const block of slot.day.blocks) {
      const item = block.items.find((i) => i.aerobic !== undefined);
      if (!item?.aerobic) continue;
      const done = sessions.some((s) => s.deletedAt === null && s.status === "done" && s.dayId === slot.dayId && s.weekIndex === plan.week);
      return { programId, dayId: slot.dayId, date: slot.date, week: plan.week, itemId: item.id, dayName: slot.day.name, prescription: item.aerobic, done };
    }
  }
  return null;
}

/** هل اختبار جري 3 كم مجدول هذا الأسبوع؟ */
export function runTestDue(plan: WeekPlan): boolean {
  return plan.tests.some((t) => t.test === "run_3k");
}
