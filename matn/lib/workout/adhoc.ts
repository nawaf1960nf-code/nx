import { getDb } from "@/lib/db";
import type { ProgramDay } from "@/lib/domain/types";

/**
 * تمرين «من اختيارك» ينتظر شاشة التمرين: صفحة الجسم تحفظه هنا ثم تنتقل إلى
 * `/workout/start?adhoc=1`، وشاشة التمرين تأخذه بـ takePendingDay().
 * المكان: جدول meta في IndexedDB (يصمد أمام إعادة التحميل)، وإن تعذّر فـ sessionStorage.
 */
const META_KEY = "adhoc:pendingDay";
const SESSION_KEY = "matn-adhoc-pending-day";
export const ADHOC_START_HREF = "/workout/start?adhoc=1";

function isProgramDay(value: unknown): value is ProgramDay {
  if (!value || typeof value !== "object") return false;
  const day = value as Partial<ProgramDay>;
  return typeof day.id === "string" && Array.isArray(day.blocks) && typeof day.name === "object" && day.name !== null;
}

function readSession(): ProgramDay | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isProgramDay(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function savePendingDay(day: ProgramDay): Promise<void> {
  try {
    await getDb().meta.put({ key: META_KEY, value: day });
    return;
  } catch {
    /* IndexedDB غير متاح (تصفح خاص قديم): نحاول تخزين الجلسة */
  }
  window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(day));
}

/** يقرأ التمرين المنتظر بدون حذفه. */
export async function peekPendingDay(): Promise<ProgramDay | null> {
  try {
    const row = await getDb().meta.get(META_KEY);
    if (isProgramDay(row?.value)) return row.value;
  } catch {
    /* نكمل للبديل */
  }
  return readSession();
}

/** يقرأ التمرين المنتظر ويحذفه (يُستدعى مرة واحدة عند بدء الجلسة). */
export async function takePendingDay(): Promise<ProgramDay | null> {
  const day = await peekPendingDay();
  try {
    await getDb().meta.delete(META_KEY);
  } catch {
    /* لا شيء */
  }
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* لا شيء */
  }
  return day;
}
