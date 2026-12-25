import { describe, expect, it } from "vitest";
import { circuitReduce, initialCircuit, roundDelta, runningSeconds } from "@/lib/workout/circuit";
import { elapsedSec, extendRest, formatClock, intervalAt, intervalTotalSec, isRestOver, remainingMs, remainingSec, restProgress, type IntervalSpec } from "@/lib/workout/timer";

const T0 = 1_700_000_000_000;

describe("مؤقت الراحة من طابع البداية", () => {
  const rest = { startedAt: T0, durationSec: 120 };
  it("الباقي يُحسب من الوقت الحالي لا من عدّاد", () => {
    expect(remainingSec(rest, T0)).toBe(120);
    expect(remainingSec(rest, T0 + 30_000)).toBe(90);
    // بعد إعادة تحميل الصفحة بـ 47.2 ثانية: يبقى 72.8 → تُعرض 73.
    expect(remainingSec(rest, T0 + 47_200)).toBe(73);
    expect(remainingMs(rest, T0 + 47_200)).toBe(72_800);
  });
  it("لا ينزل تحت الصفر وينتهي عند المدة", () => {
    expect(remainingSec(rest, T0 + 500_000)).toBe(0);
    expect(isRestOver(rest, T0 + 119_999)).toBe(false);
    expect(isRestOver(rest, T0 + 120_000)).toBe(true);
  });
  it("نسبة التقدم", () => {
    expect(restProgress(rest, T0)).toBe(0);
    expect(restProgress(rest, T0 + 60_000)).toBeCloseTo(0.5);
    expect(restProgress(rest, T0 + 999_000)).toBe(1);
  });
  it("+30 ثانية: أثناء الراحة تزيد المدة، وبعد انتهائها تبدأ 30 من الآن", () => {
    expect(remainingSec(extendRest(rest, 30, T0 + 100_000), T0 + 100_000)).toBe(50);
    const late = extendRest(rest, 30, T0 + 200_000);
    expect(remainingSec(late, T0 + 200_000)).toBe(30);
  });
  it("الوقت المنقضي والساعة", () => {
    expect(elapsedSec(T0, T0 + 65_400)).toBe(65);
    expect(elapsedSec(T0, T0 - 5)).toBe(0);
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(600)).toBe("10:00");
    expect(formatClock(3725)).toBe("1:02:05");
  });
});

describe("مؤقت الفترات", () => {
  // التزلج: 40 ث عمل / 80 ث راحة × 4.
  const spec: IntervalSpec = { workSec: 40, restSec: 80, rounds: 4, leadSec: 5 };
  const run = { startedAt: T0, roundsBefore: 0 };
  const at = (sec: number) => intervalAt(spec, run, T0 + sec * 1000);

  it("التمهيد ثم العمل ثم الراحة", () => {
    expect(at(0)).toMatchObject({ phase: "lead", round: 1, remainingMs: 5000, completedRounds: 0, switches: 0 });
    expect(at(5)).toMatchObject({ phase: "work", round: 1, remainingMs: 40_000, completedRounds: 0, switches: 1 });
    expect(at(44)).toMatchObject({ phase: "work", round: 1, remainingMs: 1000 });
    expect(at(45)).toMatchObject({ phase: "rest", round: 1, remainingMs: 80_000, completedRounds: 1, switches: 2 });
    expect(at(125)).toMatchObject({ phase: "work", round: 2, remainingMs: 40_000, completedRounds: 1, switches: 3 });
  });
  it("لا راحة بعد آخر جولة، والمدة الكلية 4×40 + 3×80 = 400", () => {
    expect(intervalTotalSec(spec)).toBe(400);
    // آخر جولة تبدأ عند 5 + 3×120 = 365 وتنتهي عند 405.
    expect(at(365)).toMatchObject({ phase: "work", round: 4, completedRounds: 3, switches: 7 });
    expect(at(404)).toMatchObject({ phase: "work", round: 4 });
    expect(at(405)).toMatchObject({ phase: "done", completedRounds: 4, switches: 8 });
    expect(at(9999)).toMatchObject({ phase: "done", completedRounds: 4 });
  });
  it("استئناف بعد جولتين منجزتين: يبقى جولتان", () => {
    const resumed = { startedAt: T0, roundsBefore: 2 };
    expect(intervalAt(spec, resumed, T0 + 5000)).toMatchObject({ phase: "work", round: 3, completedRounds: 2 });
    // 5 + 40 + 80 + 40 = 165.
    expect(intervalAt(spec, resumed, T0 + 165_000)).toMatchObject({ phase: "done", completedRounds: 4 });
  });
  it("كل الجولات منجزة قبل التشغيل", () => {
    expect(intervalAt(spec, { startedAt: T0, roundsBefore: 4 }, T0)).toMatchObject({ phase: "done", completedRounds: 4 });
  });
  it("الدراجة 20/100 × 4 بلا تمهيد", () => {
    const bike: IntervalSpec = { workSec: 20, restSec: 100, rounds: 4 };
    expect(intervalAt(bike, run, T0 + 19_999).phase).toBe("work");
    expect(intervalAt(bike, run, T0 + 20_000)).toMatchObject({ phase: "rest", completedRounds: 1 });
    expect(intervalTotalSec(bike)).toBe(380);
  });
});

describe("آلة حالات الدائرة", () => {
  it("ثلاث جولات كاملة مع أزمنتها", () => {
    let s = initialCircuit(3);
    expect(s).toMatchObject({ phase: "idle", round: 1, totalRounds: 3 });
    s = circuitReduce(s, { type: "start", at: T0 });
    expect(s.phase).toBe("running");
    expect(runningSeconds(s, T0 + 61_500)).toBe(61);
    s = circuitReduce(s, { type: "finishRound", at: T0 + 312_000, restSec: 120 });
    expect(s).toMatchObject({ phase: "resting", round: 2, roundTimes: [312], restSec: 120, restStartedAt: T0 + 312_000 });
    s = circuitReduce(s, { type: "addRest", sec: 30 });
    expect(s.restSec).toBe(150);
    s = circuitReduce(s, { type: "skipRest", at: T0 + 400_000 });
    expect(s).toMatchObject({ phase: "running", round: 2, roundStartedAt: T0 + 400_000 });
    s = circuitReduce(s, { type: "finishRound", at: T0 + 700_000, restSec: 120 });
    s = circuitReduce(s, { type: "skipRest", at: T0 + 820_000 });
    s = circuitReduce(s, { type: "finishRound", at: T0 + 1_110_400, restSec: 120 });
    expect(s).toMatchObject({ phase: "done", round: 3, roundTimes: [312, 300, 290] });
  });
  it("أحداث في غير وقتها لا تغيّر شيئًا", () => {
    const idle = initialCircuit(3);
    expect(circuitReduce(idle, { type: "finishRound", at: T0, restSec: 120 })).toBe(idle);
    expect(circuitReduce(idle, { type: "skipRest", at: T0 })).toBe(idle);
    const running = circuitReduce(idle, { type: "start", at: T0 });
    expect(circuitReduce(running, { type: "start", at: T0 + 5 })).toBe(running);
  });
  it("إلغاء الجولة الجارية لا يسجل زمنًا", () => {
    let s = circuitReduce(initialCircuit(3), { type: "start", at: T0 });
    s = circuitReduce(s, { type: "cancelRound" });
    expect(s).toMatchObject({ phase: "idle", round: 1, roundTimes: [] });
  });
  it("الاستئناف من جولات مسجلة", () => {
    expect(initialCircuit(3, 2, [300, 310])).toMatchObject({ phase: "idle", round: 3 });
    expect(initialCircuit(3, 3, [300, 310, 305])).toMatchObject({ phase: "done" });
  });
  it("تغيير عدد الجولات (4 أو 5)", () => {
    const done = initialCircuit(3, 3, [1, 2, 3]);
    expect(circuitReduce(done, { type: "setRounds", total: 4 })).toMatchObject({ phase: "idle", round: 4, totalRounds: 4 });
  });
  it("المقارنة مع آخر مرة: سالب = أسرع", () => {
    expect(roundDelta(290, [312, 300], 0)).toBe(-22);
    expect(roundDelta(305, [312, 300], 1)).toBe(5);
    expect(roundDelta(305, [312, 300], 2)).toBeNull();
    expect(roundDelta(305, null, 0)).toBeNull();
  });
});
