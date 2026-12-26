import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ACTIVITY_EXERCISE,
  bestTimeForDistance,
  cardioEntries,
  deleteRun,
  distanceUnitFor,
  elapsedMs,
  finishRun,
  formatPace,
  GPS_INITIAL,
  gpsPause,
  gpsStep,
  haversineM,
  lapRun,
  newBestsIn,
  paceSecPerUnit,
  pauseRun,
  personalBests,
  resumeRun,
  runTestSeconds,
  saveRun,
  saveRunAsTest,
  savedAsTest,
  speedPerHour,
  startRun,
  toMeters,
  undoDeleteRun,
  validateRun,
  weeklyTotals,
  weekStart,
  type CardioEntry,
  type GpsState,
} from "@/lib/run";
import { fakeClock, openDevice, uniqueDbName, USER_A, type Device } from "./sync-helpers";

const entry = (o: Partial<CardioEntry> & Pick<CardioEntry, "sessionId" | "distanceM" | "durationSec" | "startedAt">): CardioEntry => ({
  activity: "run",
  date: o.startedAt.slice(0, 10),
  segments: [{ distanceM: o.distanceM, durationSec: o.durationSec }],
  avgHr: null,
  rpe: null,
  source: "manual",
  programDay: false,
  ...o,
});

describe("pace and speed (hand-computed)", () => {
  it("5 km in 27:30 = 5:30 min/km and 10.909 km/h", () => {
    // 1650 ث ÷ 5 كم = 330 ث/كم = 5:30. السرعة = 5 ÷ (1650/3600) = 10.90909…
    expect(paceSecPerUnit(5000, 1650)).toBe(330);
    expect(formatPace(330)).toBe("5:30");
    expect(speedPerHour(5000, 1650)).toBeCloseTo(10.909, 3);
  });

  it("3 km in 14:15 = 4:45 min/km and 12.632 km/h", () => {
    // 855 ÷ 3 = 285 ث = 4:45. 3 ÷ (855/3600) = 12.6316
    expect(paceSecPerUnit(3000, 855)).toBe(285);
    expect(formatPace(285)).toBe("4:45");
    expect(speedPerHour(3000, 855)).toBeCloseTo(12.632, 3);
  });

  it("miles when the unit setting is lb: 5 km in 25:00 = 8:03 min/mi and 7.456 mph", () => {
    // 5000 م = 3.106856 ميل. 1500 ÷ 3.106856 = 482.80 ث = 8:03. 3.106856 ÷ (1500/3600) = 7.4565
    expect(distanceUnitFor("lb")).toBe("mi");
    expect(distanceUnitFor("kg")).toBe("km");
    expect(paceSecPerUnit(5000, 1500, "mi")).toBeCloseTo(482.8, 1);
    expect(formatPace(paceSecPerUnit(5000, 1500, "mi") as number)).toBe("8:03");
    expect(speedPerHour(5000, 1500, "mi")).toBeCloseTo(7.4565, 3);
    expect(toMeters(3.1, "mi")).toBe(4989); // 3.1 × 1609.344 = 4988.97
    expect(toMeters(2.5, "km")).toBe(2500);
  });

  it("pace rounds to the nearest second and never shows :60", () => {
    expect(formatPace(299.6)).toBe("5:00");
    expect(formatPace(59.4)).toBe("0:59");
  });

  it("zero distance or time has no pace", () => {
    expect(paceSecPerUnit(0, 100)).toBeNull();
    expect(speedPerHour(1000, 0)).toBeNull();
  });

  it("input limits", () => {
    expect(validateRun({ distanceM: 5000, durationSec: 1500, avgHr: 150, rpe: 7 })).toEqual([]);
    expect(validateRun({ distanceM: 0, durationSec: 0, avgHr: 20, rpe: 11 }).map((e) => e.field)).toEqual(["distance", "duration", "hr", "rpe"]);
    expect(validateRun({ distanceM: 600_000, durationSec: 1.5, avgHr: null, rpe: null }).map((e) => e.field)).toEqual(["distance", "duration"]);
  });
});

describe("personal bests come from measured times only", () => {
  it("a 5.05 km run counts for 5 km with its full time; a 5.2 km run does not (over 2%)", () => {
    expect(bestTimeForDistance({ distanceM: 5050, durationSec: 1600, segments: [] }, 5000)).toBe(1600);
    expect(bestTimeForDistance({ distanceM: 5200, durationSec: 1600, segments: [] }, 5000)).toBeNull();
    expect(bestTimeForDistance({ distanceM: 4990, durationSec: 1600, segments: [] }, 5000)).toBeNull();
  });

  it("consecutive laps give real split times: fastest 3 km window inside a 5 km run", () => {
    // لفات 1 كم: 300، 290، 280، 285، 310 ث. أسرع 3 كم متتالية = 290+280+285 = 855. أسرع 1 كم = 280.
    const segments = [300, 290, 280, 285, 310].map((durationSec) => ({ distanceM: 1000, durationSec }));
    const e = { distanceM: 5000, durationSec: 1465, segments };
    expect(bestTimeForDistance(e, 1000)).toBe(280);
    expect(bestTimeForDistance(e, 3000)).toBe(855);
    expect(bestTimeForDistance(e, 5000)).toBe(1465);
    expect(bestTimeForDistance(e, 10000)).toBeNull();
  });

  it("keeps the best per distance, ignores walks, and reports which run set a new best", () => {
    const entries = [
      entry({ sessionId: "a", distanceM: 5000, durationSec: 1700, startedAt: "2026-11-01T06:00:00.000Z" }),
      entry({ sessionId: "b", distanceM: 5000, durationSec: 1650, startedAt: "2026-11-08T06:00:00.000Z" }),
      entry({ sessionId: "c", distanceM: 5000, durationSec: 1680, startedAt: "2026-11-15T06:00:00.000Z" }),
      entry({ sessionId: "w", activity: "walk", distanceM: 5000, durationSec: 1000, startedAt: "2026-11-16T06:00:00.000Z" }),
      entry({ sessionId: "d", distanceM: 10000, durationSec: 3500, startedAt: "2026-11-20T06:00:00.000Z" }),
    ];
    const pbs = personalBests(entries);
    expect(pbs[5000]).toMatchObject({ durationSec: 1650, sessionId: "b", date: "2026-11-08" });
    expect(pbs[10000]).toMatchObject({ durationSec: 3500, sessionId: "d" });
    expect(pbs[1000]).toBeUndefined();
    expect(pbs[3000]).toBeUndefined();
    expect(newBestsIn(entries, "a")).toEqual([5000]); // أول رقم
    expect(newBestsIn(entries, "b")).toEqual([5000]);
    expect(newBestsIn(entries, "c")).toEqual([]); // أبطأ من b
    expect(newBestsIn(entries, "d")).toEqual([10000]);
  });

  it("the 3 km test accepts 3000–3060 m as measured, never a scaled time", () => {
    expect(runTestSeconds({ activity: "run", distanceM: 3000, durationSec: 912, segments: [] })).toBe(912);
    expect(runTestSeconds({ activity: "run", distanceM: 3060, durationSec: 920, segments: [] })).toBe(920);
    expect(runTestSeconds({ activity: "run", distanceM: 3100, durationSec: 920, segments: [] })).toBeNull();
    expect(runTestSeconds({ activity: "run", distanceM: 2900, durationSec: 880, segments: [] })).toBeNull();
    expect(runTestSeconds({ activity: "walk", distanceM: 3000, durationSec: 1800, segments: [] })).toBeNull();
  });
});

describe("weekly totals (weeks start on Saturday)", () => {
  it("week start", () => {
    expect(weekStart("2026-12-26")).toBe("2026-12-26"); // سبت
    expect(weekStart("2026-12-25")).toBe("2026-12-19"); // جمعة ← السبت السابق
    expect(weekStart("2026-12-27")).toBe("2026-12-26"); // أحد
    expect(weekStart("2027-01-01")).toBe("2026-12-26");
  });

  it("sums distance and time per week and keeps empty weeks as zero", () => {
    const entries = [
      entry({ sessionId: "a", distanceM: 5000, durationSec: 1700, startedAt: "2026-12-19T06:00:00.000Z" }),
      entry({ sessionId: "b", distanceM: 3200, durationSec: 1000, startedAt: "2026-12-22T06:00:00.000Z" }),
      entry({ sessionId: "c", distanceM: 10000, durationSec: 3500, startedAt: "2026-12-26T06:00:00.000Z" }),
      entry({ sessionId: "old", distanceM: 4000, durationSec: 1300, startedAt: "2026-11-30T06:00:00.000Z" }),
    ];
    const weeks = weeklyTotals(entries, "2026-12-27", 4);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-12-05", "2026-12-12", "2026-12-19", "2026-12-26"]);
    expect(weeks.map((w) => w.distanceM)).toEqual([0, 0, 8200, 10000]);
    expect(weeks[2]).toMatchObject({ durationSec: 2700, count: 2 });
  });
});

describe("GPS filter", () => {
  // 0.0001 درجة عرض ≈ 11.12 م.
  const at = (lat: number, t: number, accuracyM = 8) => ({ lat, lon: 46.7, accuracyM, at: t * 1000 });

  it("haversine: 0.001° of latitude is 111.19 m", () => {
    expect(haversineM({ lat: 24.7, lon: 46.7 }, { lat: 24.701, lon: 46.7 })).toBeCloseTo(111.19, 1);
    expect(haversineM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111_194.9, 0);
  });

  it("accumulates accepted steps and ignores poor accuracy, jitter and jumps", () => {
    let s: GpsState = GPS_INITIAL;
    s = gpsStep(s, at(24.7, 0));
    expect(s.distanceM).toBe(0);
    s = gpsStep(s, at(24.7002, 5)); // 22.24 م في 5 ث
    expect(s.distanceM).toBeCloseTo(22.24, 1);
    s = gpsStep(s, at(24.7004, 10, 45)); // دقة 45 م: مرفوضة
    expect(s.distanceM).toBeCloseTo(22.24, 1);
    expect(s.rejected).toBe(1);
    s = gpsStep(s, at(24.70021, 12)); // 1.1 م: ارتعاش، لا يُحسب ولا يحرّك المرجع
    expect(s.distanceM).toBeCloseTo(22.24, 1);
    expect(s.last?.lat).toBe(24.7002);
    s = gpsStep(s, at(24.71, 14)); // 1090 م في 9 ث = 121 م/ث: قفزة إشارة
    expect(s.distanceM).toBeCloseTo(22.24, 1);
    expect(s.rejected).toBe(2);
    s = gpsStep(s, at(24.7004, 20)); // 22.24 م أخرى
    expect(s.distanceM).toBeCloseTo(44.48, 1);
  });

  it("a point older than the last one is rejected; invalid coordinates are rejected", () => {
    let s = gpsStep(GPS_INITIAL, at(24.7, 10));
    s = gpsStep(s, at(24.7002, 5));
    expect(s.distanceM).toBe(0);
    s = gpsStep(s, { lat: 124, lon: 46.7, accuracyM: 5, at: 20_000 });
    s = gpsStep(s, { lat: Number.NaN, lon: 46.7, accuracyM: 5, at: 21_000 });
    expect(s.rejected).toBe(3);
  });

  it("bike mode allows 20 m/s; foot mode does not", () => {
    const a = at(24.7, 0);
    const b = at(24.7009, 5); // 100 م في 5 ث = 20 م/ث
    expect(gpsStep(gpsStep(GPS_INITIAL, a, "bike"), b, "bike").distanceM).toBeCloseTo(100.07, 0);
    expect(gpsStep(gpsStep(GPS_INITIAL, a, "foot"), b, "foot").distanceM).toBe(0);
  });

  it("distance covered while paused is not counted", () => {
    let s = gpsStep(GPS_INITIAL, at(24.7, 0));
    s = gpsStep(s, at(24.7002, 5));
    s = gpsPause(s);
    s = gpsStep(s, at(24.705, 300)); // مشى 530 م أثناء التوقف: تصير مرجعًا جديدًا فقط
    expect(s.distanceM).toBeCloseTo(22.24, 1);
    s = gpsStep(s, at(24.7052, 305));
    expect(s.distanceM).toBeCloseTo(44.48, 1);
  });
});

describe("live timer", () => {
  it("elapsed time survives pause/resume and comes from timestamps", () => {
    let run = startRun(1_000_000);
    expect(elapsedMs(run, 1_060_000)).toBe(60_000);
    run = pauseRun(run, 1_060_000);
    expect(elapsedMs(run, 1_500_000)).toBe(60_000);
    run = resumeRun(run, 1_500_000);
    expect(elapsedMs(run, 1_530_000)).toBe(90_000);
  });

  it("laps with a fixed lap length; the segments sum exactly to the total", () => {
    let run = startRun(0);
    run = lapRun(run, 100_400, { fixedM: 400 });
    run = lapRun(run, 100_700, { fixedM: 400 }); // 0.3 ث بعد اللفة: ضغطة مزدوجة تُهمل
    run = lapRun(run, 199_900, { fixedM: 400 });
    const done = finishRun(run, 250_300);
    expect(run.laps).toHaveLength(2);
    expect(done.durationSec).toBe(250);
    expect(done.segments).toEqual([
      { durationSec: 100, distanceM: 400 },
      { durationSec: 100, distanceM: 400 }, // 99.5 ث ← 100
      { durationSec: 50, distanceM: null },
    ]);
    expect(done.segments.reduce((s, x) => s + x.durationSec, 0)).toBe(done.durationSec);
  });

  it("GPS laps take the distance covered since the previous lap", () => {
    let run = startRun(0);
    run = lapRun(run, 300_000, { gpsTotalM: 1004.4 });
    run = lapRun(run, 590_000, { gpsTotalM: 2010 });
    const done = finishRun(run, 700_000, { gpsTotalM: 2400.2 });
    expect(done.segments.map((s) => s.distanceM)).toEqual([1004, 1006, 390]);
    expect(done.durationSec).toBe(700);
  });

  it("no laps: one segment with the whole time", () => {
    const done = finishRun(startRun(0), 1_650_000);
    expect(done).toEqual({ durationSec: 1650, segments: [{ durationSec: 1650, distanceM: null }] });
  });
});

describe("runs are stored as ordinary sessions and sets", () => {
  let dev: Device;
  beforeEach(() => {
    dev = openDevice(uniqueDbName(), { now: fakeClock().now });
  });
  afterEach(async () => {
    dev.db.close();
    await dev.db.delete();
  });
  const toLocal = (at: string) => at.slice(0, 10);

  it("saves session + one set per lap + outbox entries, and derives the entry back", async () => {
    const { sessionId } = await saveRun(dev.repo, {
      userId: USER_A,
      activity: "run",
      title: "جري",
      startedAt: "2026-12-20T06:00:00.000Z",
      segments: [
        { distanceM: 1000, durationSec: 300 },
        { distanceM: 1000, durationSec: 290 },
        { distanceM: 1000, durationSec: 280 },
      ],
      avgHr: 152,
      rpe: 7,
      source: "timer",
    });
    const session = await dev.db.sessions.get(sessionId);
    expect(session).toMatchObject({ status: "done", userId: USER_A, startedAt: "2026-12-20T06:00:00.000Z", endedAt: "2026-12-20T06:14:30.000Z", dayId: null });
    const sets = await dev.repo.getSessionSets(sessionId);
    expect(sets.map((s) => [s.exerciseId, s.loadType, s.distanceM, s.durationSec, s.setIndex])).toEqual([
      [ACTIVITY_EXERCISE.run, "distance", 1000, 300, 0],
      [ACTIVITY_EXERCISE.run, "distance", 1000, 290, 1],
      [ACTIVITY_EXERCISE.run, "distance", 1000, 280, 2],
    ]);
    expect(await dev.db.outbox.count()).toBe(5); // جلسة + 3 مجموعات + سجل النبض/الجهد
    const entries = cardioEntries(await dev.repo.listRecords("sessions", USER_A), await dev.repo.listRecords("sets", USER_A), await dev.repo.listRecords("fitnessTests", USER_A), toLocal);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ activity: "run", distanceM: 3000, durationSec: 870, avgHr: 152, rpe: 7, source: "timer", date: "2026-12-20" });
    expect(runTestSeconds(entries[0])).toBe(870);

    const test = await saveRunAsTest(dev.repo, USER_A, entries[0], 870);
    expect(test).toMatchObject({ testId: "run_3km", value: 870, unit: "sec", performedAt: "2026-12-20T06:00:00.000Z" });
    expect(savedAsTest(await dev.repo.listRecords("fitnessTests", USER_A), sessionId)?.id).toBe(test.id);
  });

  it("does not disturb an active strength session, and ignores strength sessions", async () => {
    const { session: active } = await dev.repo.startSession({ userId: USER_A, title: "صدر" });
    await dev.repo.logSet({ sessionId: active.id, exerciseId: "bench-press", loadType: "barbell_total", weightG: 80000, reps: 8 });
    await saveRun(dev.repo, { userId: USER_A, activity: "walk", title: "مشي", startedAt: "2026-12-20T06:00:00.000Z", segments: [{ distanceM: 2000, durationSec: 1300 }], avgHr: null, rpe: null, source: "manual" });
    expect((await dev.repo.getActiveSession(USER_A))?.id).toBe(active.id);
    const entries = cardioEntries(await dev.repo.listRecords("sessions", USER_A), await dev.repo.listRecords("sets", USER_A), [], toLocal);
    expect(entries.map((e) => e.activity)).toEqual(["walk"]);
    expect(await dev.db.fitnessTests.count()).toBe(0); // إدخال يدوي بلا نبض ولا جهد: لا سجل إضافي
  });

  it("delete is soft and can be undone", async () => {
    const { sessionId } = await saveRun(dev.repo, { userId: USER_A, activity: "bike", title: "دراجة", startedAt: "2026-12-20T06:00:00.000Z", segments: [{ distanceM: 20000, durationSec: 3000 }], avgHr: 130, rpe: null, source: "manual" });
    const read = async () => cardioEntries(await dev.repo.listRecords("sessions", USER_A), await dev.repo.listRecords("sets", USER_A), await dev.repo.listRecords("fitnessTests", USER_A), toLocal);
    const { extraId } = await deleteRun(dev.repo, USER_A, sessionId);
    expect(await read()).toEqual([]);
    expect(await dev.db.sessions.count()).toBe(1); // ما زال موجودًا (محذوف ناعمًا)
    await undoDeleteRun(dev.repo, sessionId, extraId);
    expect((await read())[0]).toMatchObject({ distanceM: 20000, avgHr: 130 });
  });
});
