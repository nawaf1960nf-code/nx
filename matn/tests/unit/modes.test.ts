/**
 * الأوضاع: رمضان (تواريخ أم القرى عبر Intl فقط)، الوقت القصير، مدة أسبوع التخفيف، وقراءة الحالة.
 * أزمنة التقصير محسوبة يدويًا من ثوابت المحرك: المجموعة 45 ث + الراحة، دقيقة تجهيز لكل تمرين، 5 دقائق إحماء.
 */
import { describe, expect, it } from "vitest";
import type { Program } from "@/lib/domain/types";
import { applyModes, combineAdjust, displayDuration, estimateMinutes, shortenDay } from "@/lib/modes/apply";
import { DEFAULT_MODES, anyModeActive, clockToMinutes, minutesToClock, ramadanActive, readModes, shortActive, suggestRamadanRange, type ModesState } from "@/lib/modes/state";
import { getProgram, resolveDay } from "@/lib/programs";
import type { PlanSourceDay } from "@/lib/workout/plan";

const item = (id: string, sets: number, restSec: number, baseSets?: number) => ({ id, exerciseId: id, name: { ar: id, en: id }, sets, restSec, target: { kind: "reps", min: 8, max: 10 }, ...(baseSets !== undefined ? { baseSets } : {}) });
const day = (items: ReturnType<typeof item>[], estMinutes = 30): PlanSourceDay =>
  ({ id: "d", name: { ar: "يوم", en: "Day" }, estMinutes, blocks: items.map((it) => ({ id: `b-${it.id}`, type: "straight", items: [it] })) }) as unknown as PlanSourceDay;

// أ: 4×(45+120)/60+1 = 12 · ب: 3×(45+90)/60+1 = 7.75 · ج: 3×(45+60)/60+1 = 6.25 · إحماء 5 → 31 دقيقة
const ABC = () => day([item("a", 4, 120), item("b", 3, 90), item("c", 3, 60)]);
const sets = (d: PlanSourceDay) => d.blocks.flatMap((b) => b.items).map((i) => `${i.id}:${i.sets}`);

describe("تقدير الزمن", () => {
  it("31 دقيقة لليوم المرجعي", () => {
    expect(estimateMinutes(ABC())).toBe(31);
  });
});

describe("تقصير اليوم", () => {
  it("يدخل أصلًا: لا تغيير ونفس الكائن", () => {
    const d = ABC();
    const r = shortenDay(d, 31);
    expect(r).toMatchObject({ changed: false, cutSets: 0, removedItemIds: [], minutes: 31 });
    expect(r.day).toBe(d);
  });
  it("30 دقيقة: مجموعة واحدة من الأكثر مجموعات (أ: 4→3 = 9.25) → 28.25", () => {
    const r = shortenDay(ABC(), 30);
    expect(sets(r.day)).toEqual(["a:3", "b:3", "c:3"]);
    expect(r).toMatchObject({ changed: true, cutSets: 1, removedItemIds: [], minutes: 28 });
  });
  it("20 دقيقة: كلها لمجموعتين (6.5 + 5.5 + 4.5 + 5 = 21.5) ثم يُحذف الأخير → 17", () => {
    const r = shortenDay(ABC(), 20);
    expect(sets(r.day)).toEqual(["a:2", "b:2"]);
    expect(r).toMatchObject({ cutSets: 4, removedItemIds: ["c"], minutes: 17 });
  });
  it("حد صغير جدًا: يبقى تمرين واحد بمجموعتين على الأقل (11.5 دقيقة) ولا يدّعي أنه دخل", () => {
    const r = shortenDay(ABC(), 10);
    expect(sets(r.day)).toEqual(["a:2"]);
    expect(r.removedItemIds).toEqual(["c", "b"]);
    expect(r.minutes).toBe(12);
    expect(estimateMinutes(r.day)).toBe(11.5);
  });
  it("لا يعدّل اليوم الأصلي", () => {
    const d = ABC();
    shortenDay(d, 10);
    expect(sets(d)).toEqual(["a:4", "b:3", "c:3"]);
  });
  it("برنامج المالك: 45 دقيقة تدخل فعلًا، والتمارين الأولى تبقى", () => {
    const program = getProgram("owner-16w") as Program;
    const d = resolveDay(program, "u1", 1) as unknown as PlanSourceDay;
    const r = shortenDay(d, 45);
    expect(r.changed).toBe(true);
    expect(estimateMinutes(r.day)).toBeLessThanOrEqual(45);
    const kept = r.day.blocks.flatMap((b) => b.items).map((i) => i.id);
    const all = d.blocks.flatMap((b) => b.items).map((i) => i.id);
    expect(kept).toEqual(all.slice(0, kept.length));
    for (const it of r.day.blocks.flatMap((b) => b.items)) if ((it.setUnit ?? "sets") === "sets") expect(it.sets).toBeGreaterThanOrEqual(2);
  });
});

describe("المدة المعروضة (أسبوع التخفيف)", () => {
  it("نصف المجموعات: 60 دقيقة مكتوبة تصير 40", () => {
    // الأصل 4 مجموعات راحة 120: 5 + 12 = 17. بعد التخفيف مجموعتان: 5 + 6.5 = 11.5 → ×0.676 → 40.6 → 40
    const deload = day([item("a", 2, 120, 4)], 60);
    expect(displayDuration(deload, deload)).toEqual({ min: 40, max: 40 });
  });
  it("بلا تغيير: المدة المكتوبة كما هي", () => {
    const d = day([item("a", 4, 120, 4)], 60);
    expect(displayDuration(d, d)).toEqual({ min: 60, max: 60 });
  });
  it("برنامج المالك: أسبوع التخفيف 8 أقصر من الأسبوع 1 والمدى المكتوب 65–75 يبقى في الأسبوع العادي", () => {
    const program = getProgram("owner-16w") as Program;
    const w1 = resolveDay(program, "u1", 1) as unknown as PlanSourceDay;
    const w8 = resolveDay(program, "u1", 8) as unknown as PlanSourceDay;
    expect(displayDuration(w1, w1)).toEqual({ min: 65, max: 75 });
    const d8 = displayDuration(w8, w8);
    expect(d8.max).toBeLessThan(65);
    expect(d8.min % 5).toBe(0);
  });
});

const modes = (over: Partial<ModesState>): ModesState => ({ ...DEFAULT_MODES, ...over });

describe("تطبيق الأوضاع", () => {
  it("بلا أوضاع: اليوم كما هو", () => {
    const d = ABC();
    const r = applyModes({ day: d, state: DEFAULT_MODES, today: "2026-03-07", pool: [], injuries: [] });
    expect(r.day).toBe(d);
    expect(r.notes).toEqual([]);
    expect(r.adjust).toEqual({ setsDelta: 0, rirDelta: 0, loadFactor: 1 });
  });
  it("وقت قصير 30: نفس نتيجة shortenDay مع ملاحظة بالأرقام", () => {
    const r = applyModes({ day: ABC(), state: modes({ shortTime: { on: true, minutes: 30, onlyDate: null } }), today: "2026-03-07", pool: [], injuries: [] });
    expect(sets(r.day)).toEqual(["a:3", "b:3", "c:3"]);
    expect(r.notes).toEqual([{ mode: "short", maxMinutes: 30, minutes: 28, cutSets: 1, removed: 0, fits: true }]);
  });
  it("وقت قصير ليوم واحد لا يطبَّق في يوم آخر", () => {
    const state = modes({ shortTime: { on: true, minutes: 20, onlyDate: "2026-03-07" } });
    expect(applyModes({ day: ABC(), state, today: "2026-03-08", pool: [], injuries: [] }).notes).toEqual([]);
    expect(applyModes({ day: ABC(), state, today: "2026-03-07", pool: [], injuries: [] }).notes).toHaveLength(1);
  });
  it("رمضان قبل الإفطار: أرقام المحرك (حمل 90%، مجموعة أقل، خزان +1، حد 45 دقيقة)", () => {
    const state = modes({ ramadan: { on: true, from: "2026-02-18", to: "2026-03-19", timing: "before_iftar", iftarMin: null, fajrMin: null } });
    const r = applyModes({ day: ABC(), state, today: "2026-03-01", pool: [], injuries: [] });
    expect(r.adjust).toEqual({ setsDelta: -1, rirDelta: 1, loadFactor: 0.9 });
    const note = r.notes.find((n) => n.mode === "ramadan");
    expect(note).toBeDefined();
    expect(JSON.stringify(note)).toContain("ramadan.before_iftar");
    // خارج المدى: لا شيء
    expect(applyModes({ day: ABC(), state, today: "2026-03-20", pool: [], injuries: [] }).notes).toEqual([]);
  });
  it("رمضان بعد الإفطار: لا تخفيف", () => {
    const state = modes({ ramadan: { on: true, from: null, to: null, timing: "after_iftar", iftarMin: null, fajrMin: null } });
    expect(applyModes({ day: ABC(), state, today: "2026-03-01", pool: [], injuries: [] }).adjust).toEqual({ setsDelta: 0, rirDelta: 0, loadFactor: 1 });
  });
  it("دمج التعديلات: الأكثر تحفظًا من الاثنين ولا يتراكمان (تعب + رمضان لا يحذفان مجموعتين)", () => {
    expect(combineAdjust({ setsDelta: -1, rirDelta: 1, loadFactor: 0.9 }, { setsDelta: -1, rirDelta: 0, loadFactor: 0.95 })).toEqual({ setsDelta: -1, rirDelta: 1, loadFactor: 0.9 });
    expect(combineAdjust({ setsDelta: 0, rirDelta: 0, loadFactor: 1 }, { setsDelta: -1, rirDelta: 1, loadFactor: 0.9 })).toEqual({ setsDelta: -1, rirDelta: 1, loadFactor: 0.9 });
  });
});

describe("رمضان: المدى والتواريخ", () => {
  it("فعّال داخل المدى فقط، وبلا مدى يتبع المفتاح", () => {
    const r = (from: string | null, to: string | null, on = true) => ({ ramadan: { ...DEFAULT_MODES.ramadan, on, from, to } });
    expect(ramadanActive(r("2026-02-18", "2026-03-19"), "2026-02-18")).toBe(true);
    expect(ramadanActive(r("2026-02-18", "2026-03-19"), "2026-03-19")).toBe(true);
    expect(ramadanActive(r("2026-02-18", "2026-03-19"), "2026-02-17")).toBe(false);
    expect(ramadanActive(r("2026-02-18", "2026-03-19"), "2026-03-20")).toBe(false);
    expect(ramadanActive(r(null, null), "2030-01-01")).toBe(true);
    expect(ramadanActive(r("2026-02-18", "2026-03-19", false), "2026-03-01")).toBe(false);
  });
  it("اقتراح المدى من تقويم أم القرى: رمضان 1447 = 18 فبراير إلى 19 مارس 2026", () => {
    // مرجع: تقويم أم القرى الرسمي، 1 رمضان 1447 = 18 فبراير 2026، و1 شوال = 20 مارس 2026.
    expect(suggestRamadanRange("2026-01-10")).toEqual({ from: "2026-02-18", to: "2026-03-19" });
    // داخل رمضان يرجع نفس المدى من أوله
    expect(suggestRamadanRange("2026-03-06")).toEqual({ from: "2026-02-18", to: "2026-03-19" });
    expect(suggestRamadanRange("2026-02-18")).toEqual({ from: "2026-02-18", to: "2026-03-19" });
    expect(suggestRamadanRange("2026-03-19")).toEqual({ from: "2026-02-18", to: "2026-03-19" });
  });
  it("بعد رمضان يقترح القادم: 1448 = 8 فبراير إلى 8 مارس 2027", () => {
    expect(suggestRamadanRange("2026-03-20")).toEqual({ from: "2027-02-08", to: "2027-03-08" });
  });
  it("الساعة ↔ الدقائق", () => {
    expect(minutesToClock(18 * 60 + 35)).toBe("18:35");
    expect(minutesToClock(5)).toBe("00:05");
    expect(clockToMinutes("18:35")).toBe(1115);
    expect(clockToMinutes("4:07")).toBe(247);
    expect(clockToMinutes("24:00")).toBeNull();
    expect(clockToMinutes("12:60")).toBeNull();
    expect(clockToMinutes("abc")).toBeNull();
  });
});

describe("قراءة حالة الأوضاع", () => {
  it("الافتراضي عند الغياب أو العطب", () => {
    expect(readModes(undefined)).toEqual(DEFAULT_MODES);
    expect(readModes({ modes: 5 })).toEqual(DEFAULT_MODES);
    expect(anyModeActive(DEFAULT_MODES, "2026-03-07")).toBe(false);
  });
  it("القيم الغريبة تُهمل والصحيحة تبقى", () => {
    const m = readModes({ modes: { ramadan: { on: true, from: "2026-02-18", to: "nope", timing: "noon", iftarMin: 1115, fajrMin: 9999 }, travel: { on: true, kit: "barbell" }, shortTime: { on: true, minutes: 25, onlyDate: "2026-03-07" }, swaps: { a: "x", b: 3, c: "" } } });
    expect(m.ramadan).toEqual({ on: true, from: "2026-02-18", to: null, timing: "after_iftar", iftarMin: 1115, fajrMin: null });
    expect(m.travel).toEqual({ on: true, kit: "bodyweight" });
    expect(m.shortTime).toEqual({ on: true, minutes: 30, onlyDate: "2026-03-07" });
    expect(m.swaps).toEqual({ a: "x" });
    expect(shortActive(m, "2026-03-07")).toBe(true);
    expect(shortActive(m, "2026-03-08")).toBe(false);
    expect(anyModeActive(m, "2026-03-08")).toBe(true);
  });
});
