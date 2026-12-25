/** التقويم: تحريك الأيام، يوم الراحة، تعويض الفائت، تأخير البرنامج، وشبكة الشهر. */
import { describe, expect, it } from "vitest";
import type { Program, WorkoutSession } from "@/lib/domain/types";
import {
  addMonths,
  calendarDay,
  markRest,
  missedWeeksBefore,
  missingDays,
  monthGrid,
  monthOf,
  monthSummary,
  moveDay,
  orderForWeek,
  placeDay,
  planWithCalendar,
  readCalendar,
  shiftedStart,
  suggestReschedule,
  swapSlots,
  warningsFor,
  type CalendarState,
  type ProgramRef,
} from "@/lib/coach/schedule";
import { getProgram } from "@/lib/programs";

const program = getProgram("owner-16w") as Program;
// 2026-03-07 سبت. ترتيب البرنامج الافتراضي: u1, l1, aero, fn, u2, l2, راحة.
const START = "2026-03-07";
const BASE = ["u1", "l1", "aero", "fn", "u2", "l2", null];
const ref: ProgramRef = { program, startedOn: START, weekOrder: null };
const noCal: CalendarState = { recordId: "r1", weekOverrides: {} };
const toLocalDate = (at: string) => at.slice(0, 10);
const session = (date: string, status: WorkoutSession["status"] = "done", deletedAt: string | null = null) => ({ id: date, startedAt: `${date}T17:00:00.000Z`, status, deletedAt }) as unknown as WorkoutSession;

describe("تحريك أيام الأسبوع", () => {
  it("قدّم/أخّر يبدّل مع الجار ولا يتجاوز حافة الأسبوع", () => {
    expect(moveDay(BASE, 1, -1)).toEqual(["l1", "u1", "aero", "fn", "u2", "l2", null]);
    expect(moveDay(BASE, 5, 1)).toEqual(["u1", "l1", "aero", "fn", "u2", null, "l2"]);
    expect(moveDay(BASE, 0, -1)).toBeNull();
    expect(moveDay(BASE, 6, 1)).toBeNull();
    expect(BASE).toEqual(["u1", "l1", "aero", "fn", "u2", "l2", null]);
  });
  it("السحب يبدّل خانتين", () => {
    expect(swapSlots(BASE, 0, 6)).toEqual([null, "l1", "aero", "fn", "u2", "l2", "u1"]);
  });
  it("يوم راحة يُسقط التمرين، وإرجاعه يحتاج خانة راحة ولا يتكرر", () => {
    const rested = markRest(BASE, 2);
    expect(rested).toEqual(["u1", "l1", null, "fn", "u2", "l2", null]);
    expect(missingDays(program, rested)).toEqual(["aero"]);
    expect(missingDays(program, BASE)).toEqual([]);
    expect(placeDay(rested, 6, "aero")).toEqual(["u1", "l1", null, "fn", "u2", "l2", "aero"]);
    expect(placeDay(rested, 0, "aero")).toBeNull(); // الخانة مشغولة
    expect(placeDay(rested, 2, "u1")).toBeNull(); // اليوم موجود أصلًا
  });
  it("التحذيرات من قواعد المحرك (عضلة ليومين متتاليين) مع سببها", () => {
    const w = warningsFor(program, BASE);
    expect(w.length).toBeGreaterThan(0);
    for (const x of w) expect(x.reason.key).toMatch(/^schedule\./);
    // أسبوع كله راحة: لا تحذير
    expect(warningsFor(program, [null, null, null, null, null, null, null])).toEqual([]);
  });
});

describe("ترتيب الأسبوع: تعديل الأسبوع ← ترتيب المستخدم ← ترتيب البرنامج", () => {
  it("الافتراضي", () => {
    expect(orderForWeek(ref, 1, noCal)).toEqual(BASE);
  });
  it("ترتيب المستخدم الدائم (weekOrder) يُطبَّق على كل الأسابيع", () => {
    const custom = [null, "u1", "l1", "aero", "fn", "u2", "l2"];
    const r = { ...ref, weekOrder: custom };
    expect(orderForWeek(r, 1, noCal)).toEqual(custom);
    expect(orderForWeek(r, 9, noCal)).toEqual(custom);
  });
  it("تعديل أسبوع واحد يغلب في ذلك الأسبوع فقط", () => {
    const cal: CalendarState = { recordId: "r1", weekOverrides: { "2": ["l1", "u1", "aero", "fn", "u2", "l2", null] } };
    expect(orderForWeek(ref, 2, cal)[0]).toBe("l1");
    expect(orderForWeek(ref, 3, cal)[0]).toBe("u1");
    // تمرين اليوم يتبع التعديل: 14 مارس = أول يوم في الأسبوع الثاني
    const { now, plan } = planWithCalendar(ref, "2026-03-14", cal);
    expect(now.week).toBe(2);
    expect(plan.days[0].dayId).toBe("l1");
    expect(planWithCalendar(ref, "2026-03-07", cal).plan.days[0].dayId).toBe("u1");
  });
  it("قراءة الحالة: تعديلات برنامج آخر تُلغى، والقيم المعطوبة تُهمل", () => {
    const extra = { calendar: { recordId: "r1", weekOverrides: { "2": BASE, x: BASE, "3": ["u1"], "4": [1, 2, 3, 4, 5, 6, 7] } } };
    expect(readCalendar(extra, "r1")).toEqual({ recordId: "r1", weekOverrides: { "2": BASE } });
    expect(readCalendar(extra, "other")).toEqual({ recordId: "other", weekOverrides: {} });
    expect(readCalendar(undefined, null)).toEqual({ recordId: null, weekOverrides: {} });
  });
});

describe("تعويض يوم فائت (قواعد المحرك)", () => {
  it("فات أول يوم: كل الأيام تتأخر يومًا إلى خانة الراحة، مع سبب", () => {
    const r = suggestReschedule(program, BASE, ["missed", "today", "upcoming", "upcoming", "upcoming", "upcoming", "rest"], 1);
    expect(r).not.toBeNull();
    expect(r!.missedIndex).toBe(0);
    expect(r!.week).toEqual([null, "u1", "l1", "aero", "fn", "u2", "l2"]);
    expect(r!.dropped).toEqual([]);
    expect(r!.reason.key).toMatch(/^reschedule\./);
    expect(r!.moved[0]).toEqual({ dayId: "u1", from: 0, to: 1 });
  });
  it("لا يوم فائت: لا اقتراح", () => {
    expect(suggestReschedule(program, BASE, ["done", "today", "upcoming", "upcoming", "upcoming", "upcoming", "rest"], 1)).toBeNull();
  });
  it("يوم راحة مرّ ليس فائتًا", () => {
    const order = [null, "u1", "l1", "aero", "fn", "u2", "l2"];
    expect(suggestReschedule(program, order, ["rest", "today", "upcoming", "upcoming", "upcoming", "upcoming", "upcoming"], 1)).toBeNull();
  });
  it("الأيام المنجزة لا تتحرك", () => {
    const r = suggestReschedule(program, BASE, ["done", "missed", "today", "upcoming", "upcoming", "upcoming", "rest"], 2);
    expect(r).not.toBeNull();
    expect(r!.week[0]).toBe("u1");
    expect(r!.missedIndex).toBe(1);
  });
});

describe("أسبوع فائت كامل", () => {
  const input = { startedOn: START, totalWeeks: 16, toLocalDate };
  it("تمرّن الأسبوع الأول ثم غاب الثاني: أسبوع واحد فائت في الثالث", () => {
    expect(missedWeeksBefore({ ...input, today: "2026-03-22", sessions: [session("2026-03-08")] })).toBe(1);
  });
  it("غاب أسبوعين متتاليين", () => {
    expect(missedWeeksBefore({ ...input, today: "2026-03-30", sessions: [session("2026-03-08")] })).toBe(2);
  });
  it("الأسبوع السابق فيه تمرين: صفر", () => {
    expect(missedWeeksBefore({ ...input, today: "2026-03-22", sessions: [session("2026-03-08"), session("2026-03-16")] })).toBe(0);
  });
  it("لم يتمرن ولا مرة، أو الأسبوع الأول، أو الجلسات محذوفة/غير منتهية: صفر", () => {
    expect(missedWeeksBefore({ ...input, today: "2026-03-22", sessions: [] })).toBe(0);
    expect(missedWeeksBefore({ ...input, today: "2026-03-10", sessions: [session("2026-03-08")] })).toBe(0);
    expect(missedWeeksBefore({ ...input, today: "2026-03-22", sessions: [session("2026-03-08", "done", "2026-03-09T00:00:00.000Z"), session("2026-03-09", "active")] })).toBe(0);
  });
  it("تأخير البرنامج بأسابيع كاملة يحافظ على يوم الأسبوع", () => {
    expect(shiftedStart(START, 1)).toBe("2026-03-14");
    expect(shiftedStart(START, 2)).toBe("2026-03-21");
    expect(shiftedStart(START, 0)).toBe(START);
    expect(shiftedStart(START, -3)).toBe(START);
    // بعد التأخير أسبوعًا يعود المستخدم لنفس أسبوع البرنامج الذي فاته
    expect(planWithCalendar({ ...ref, startedOn: shiftedStart(START, 1) }, "2026-03-22", noCal).now.week).toBe(2);
    expect(planWithCalendar(ref, "2026-03-22", noCal).now.week).toBe(3);
  });
});

describe("شبكة الشهر", () => {
  it("مارس 2026 يبدأ الأحد: الصف الأول يبدأ من سبت 28 فبراير، خمسة صفوف", () => {
    const grid = monthGrid({ year: 2026, month: 3 });
    expect(grid).toHaveLength(5);
    expect(grid[0][0]).toBe("2026-02-28");
    expect(grid[0][1]).toBe("2026-03-01");
    expect(grid[4][6]).toBe("2026-04-03");
    for (const row of grid) expect(row).toHaveLength(7);
  });
  it("فبراير 2026 (28 يومًا يبدأ الأحد): خمسة صفوف؛ أغسطس 2026 يبدأ السبت بلا أيام سابقة", () => {
    expect(monthGrid({ year: 2026, month: 2 })[0][0]).toBe("2026-01-31");
    const aug = monthGrid({ year: 2026, month: 8 });
    expect(aug[0][0]).toBe("2026-08-01");
    expect(aug).toHaveLength(5);
  });
  it("التنقل بين الشهور يعبر السنة", () => {
    expect(monthOf("2026-03-06")).toEqual({ year: 2026, month: 3 });
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonths({ year: 2026, month: 3 }, -14)).toEqual({ year: 2025, month: 1 });
  });
  it("حالة اليوم: منجز/فائت/اليوم/قادم/راحة/خارج البرنامج", () => {
    const done = new Set(["2026-03-07", "2026-03-01"]);
    const day = (date: string) => calendarDay({ date, ref, cal: noCal, today: "2026-03-10", done });
    expect(day("2026-03-07")).toMatchObject({ state: "done", week: 1, index: 0, dayId: "u1" });
    expect(day("2026-03-08")).toMatchObject({ state: "missed", dayId: "l1" });
    expect(day("2026-03-10")).toMatchObject({ state: "today", dayId: "fn" });
    expect(day("2026-03-11")).toMatchObject({ state: "upcoming", dayId: "u2" });
    expect(day("2026-03-13")).toMatchObject({ state: "rest", dayId: null, week: 1, index: 6 });
    expect(day("2026-03-06")).toMatchObject({ state: "outside", week: null });
    expect(day("2026-03-01")).toMatchObject({ state: "done", week: null }); // تمرين قبل بداية البرنامج يبقى ظاهرًا
    expect(day("2026-06-27")).toMatchObject({ state: "outside" }); // بعد 16 أسبوعًا (112 يومًا)
    expect(day("2026-06-26")).toMatchObject({ week: 16, index: 6 });
  });
  it("ملخص الشهر يعدّ أيام البرنامج فقط", () => {
    const done = new Set(["2026-03-07", "2026-03-09"]);
    const days = monthGrid({ year: 2026, month: 3 })
      .flat()
      .filter((d) => d.startsWith("2026-03"))
      .map((date) => calendarDay({ date, ref, cal: noCal, today: "2026-03-10", done }));
    const s = monthSummary(days);
    // 7..9 مارس: منجز، فائت، منجز. 10 مارس اليوم.
    expect(s.done).toBe(2);
    expect(s.missed).toBe(1);
    expect(s.planned).toBe(22); // 3 أسابيع × 6 + (28..31 مارس = 4)
  });
});
