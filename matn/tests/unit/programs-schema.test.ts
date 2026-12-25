/** التحقق من الملف الخام ومحلّلات النصوص: أخطاء واضحة بمسار الحقل، ولا تخمين. */
import { describe, expect, it } from "vitest";
import ownerLinks from "@/data/exercises/owner-program-map.json";
import rawJson from "@/data/programs/program.json";
import {
  mapMuscleId,
  OWNER_MUSCLE_ID_MAP,
  ownerProgram,
  parseDurationMinutes,
  parseKind,
  parseRawProgram,
  parseRest,
  parseSetUnit,
  parseTarget,
  parseWeeks,
  ProgramFileError,
  type OwnerExerciseLinks,
  type RawProgram,
} from "@/lib/programs";

const links = ownerLinks as OwnerExerciseLinks;
const clone = (): RawProgram => JSON.parse(JSON.stringify(rawJson)) as RawProgram;

function issuesOf(fn: () => unknown): string[] {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ProgramFileError);
    return (e as ProgramFileError).issues;
  }
  throw new Error("لم يُرمَ خطأ");
}

describe("parseRawProgram", () => {
  it("يقبل ملف المالك كما هو", () => {
    const parsed = parseRawProgram(rawJson);
    expect(parsed.days).toHaveLength(6);
    expect(parsed).toEqual(rawJson);
  });

  it("حقل ناقص ← خطأ بمساره", () => {
    const bad = clone() as unknown as { days: { groups: { exercises: Record<string, unknown>[] }[] }[] };
    delete bad.days[0].groups[0].exercises[0].cueAr;
    const issues = issuesOf(() => parseRawProgram(bad));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("days[0].groups[0].exercises[0].cueAr");
  });

  it("حقل غير معروف ← خطأ (لا يُهمل بصمت)", () => {
    const bad = clone() as unknown as { days: Record<string, unknown>[] };
    bad.days[1].tempoAr = "3-1-1";
    const issues = issuesOf(() => parseRawProgram(bad));
    expect(issues.join("\n")).toContain("days[1]");
    expect(issues.join("\n")).toContain("tempoAr");
  });

  it("نوع خاطئ، هدف غير رقمي، عضلة غير معرّفة، تمرين مكرر في اليوم", () => {
    const a = clone();
    (a.days[0].groups[0].exercises[0] as unknown as { sets: unknown }).sets = "4";
    expect(issuesOf(() => parseRawProgram(a))[0]).toContain("days[0].groups[0].exercises[0].sets");

    const b = clone();
    b.days[0].groups[0].exercises[1].target = "عشرة";
    expect(issuesOf(() => parseRawProgram(b))[0]).toContain("days[0].groups[0].exercises[1].target");

    const c = clone();
    c.days[0].groups[0].exercises[0].primaryMuscles = ["pecs"];
    expect(issuesOf(() => parseRawProgram(c))[0]).toContain("pecs");

    const d = clone();
    d.days[0].groups[1].exercises[0].id = d.days[0].groups[0].exercises[0].id;
    expect(issuesOf(() => parseRawProgram(d))[0]).toContain("مكرر");

    expect(issuesOf(() => parseRawProgram(null)).length).toBeGreaterThan(0);
    expect(issuesOf(() => parseRawProgram({ ...clone(), schemaVersion: 2 }))[0]).toContain("schemaVersion");
  });
});

describe("ownerProgram: أخطاء المحوّل", () => {
  it("وحدة هدف أو راحة لا يفهمها ← خطأ بمسار التمرين", () => {
    const a = clone();
    a.days[0].groups[0].exercises[0].targetUnitAr = "قفزة";
    const ia = issuesOf(() => ownerProgram(a, links));
    expect(ia[0]).toContain("days[0].groups[0].exercises[0]");
    expect(ia[0]).toContain("قفزة");

    const b = clone();
    b.days[0].groups[0].exercises[0].restAr = "دقيقتين";
    expect(issuesOf(() => ownerProgram(b, links))[0]).toContain("دقيقتين");
  });

  it("تمرين بلا ربط لبديله أو لخيار البار ← خطأ", () => {
    const partial: Record<string, OwnerExerciseLinks[string]> = { ...links };
    delete partial["lat-pulldown"];
    partial["chest-press-machine"] = { ...links["chest-press-machine"], barbellOptionId: null };
    const issues = issuesOf(() => ownerProgram(rawJson, partial));
    expect(issues).toHaveLength(2);
    expect(issues.join("\n")).toContain("days[0].groups[0].exercises[1].alternative");
    expect(issues.join("\n")).toContain("days[0].groups[0].exercises[0].barbellOptionFromWeek5");
  });

  it("تغيّر نص مرحلة بُنيت عليه قاعدة ← خطأ يطلب تحديث القواعد", () => {
    const a = clone();
    a.phases[0].itemsAr[1] = "اللياقة: الدائرة 4 جولات.";
    const issues = issuesOf(() => ownerProgram(a, links));
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toContain("phases[0].itemsAr[1]");
    expect(issues[0]).toContain("owner-rules.ts");

    const b = clone();
    b.phases.pop();
    expect(issuesOf(() => ownerProgram(b, links)).join("\n")).toContain("عدد المراحل");
  });

  it("سوبر ست بلا تمرين بعده، ودائرة بلا راحة مكتوبة ← خطأ", () => {
    const a = clone();
    const g = a.days[0].groups[1];
    g.exercises[g.exercises.length - 1].supersetNoteAr = "سوبر ست مع التمرين اللي بعده";
    expect(issuesOf(() => ownerProgram(a, links)).join("\n")).toContain("سوبر ست بلا تمرين بعده");

    const b = clone();
    b.days[3].groups[1].noteAr = "سوّ المحطات ورا بعض.";
    expect(issuesOf(() => ownerProgram(b, links)).join("\n")).toContain("راحة الدائرة");
  });
});

describe("محلّلات النصوص", () => {
  it("parseRest", () => {
    expect(parseRest("2-3 د")).toEqual({ sec: 120, range: { min: 120, max: 180 } });
    expect(parseRest("60 ث")).toEqual({ sec: 60 });
    expect(parseRest("3 د")).toEqual({ sec: 180 });
    expect(parseRest("100 ث")).toEqual({ sec: 100 });
    expect(parseRest(null)).toEqual({ sec: 0 });
    expect(() => parseRest("دقيقة")).toThrow();
    expect(() => parseRest("3-2 د")).toThrow();
    expect(() => parseRest("60")).toThrow();
  });

  it("parseTarget", () => {
    expect(parseTarget("6-8", "تكرار")).toEqual({ kind: "reps", min: 6, max: 8 });
    expect(parseTarget("15", "تكرار")).toEqual({ kind: "reps", min: 15, max: 15 });
    expect(parseTarget("8", "لكل جهة")).toEqual({ kind: "reps", min: 8, max: 8, perSide: "side" });
    expect(parseTarget("10-12", "لكل رجل")).toEqual({ kind: "reps", min: 10, max: 12, perSide: "leg" });
    expect(parseTarget("30-45", "ثانية لكل جهة")).toEqual({ kind: "time", seconds: 30, maxSeconds: 45, perSide: "side" });
    expect(parseTarget("40", "ثانية قوية")).toEqual({ kind: "time", seconds: 40 });
    expect(parseTarget("20", "ثانية سريع")).toEqual({ kind: "time", seconds: 20 });
    expect(parseTarget("5", "دقائق")).toEqual({ kind: "time", seconds: 300 });
    expect(parseTarget("20-25", "دقيقة")).toEqual({ kind: "time", seconds: 1200, maxSeconds: 1500 });
    expect(parseTarget("30", "دقيقة تقريبًا")).toEqual({ kind: "time", seconds: 1800, approx: true });
    expect(parseTarget("250", "متر قوي")).toEqual({ kind: "distance", meters: 250 });
    expect(parseTarget("30", "متر لكل يد")).toEqual({ kind: "distance", meters: 30, perSide: "hand" });
    expect(parseTarget("200-400", "متر")).toEqual({ kind: "distance", meters: 200, maxMeters: 400 });
    expect(() => parseTarget("10", "كيلو")).toThrow();
    expect(() => parseTarget("10", "تكرار تقريبًا")).toThrow();
    expect(() => parseTarget("10", "ثانية ممتعة")).toThrow();
    expect(() => parseTarget("12-10", "تكرار")).toThrow();
    expect(() => parseTarget("x", "تكرار")).toThrow();
  });

  it("parseDurationMinutes و parseWeeks و parseSetUnit و parseKind", () => {
    expect(parseDurationMinutes("65 إلى 75 دقيقة")).toEqual({ min: 65, max: 75 });
    expect(parseDurationMinutes("45 دقيقة")).toEqual({ min: 45, max: 45 });
    expect(() => parseDurationMinutes("ساعة")).toThrow();
    expect(parseWeeks("الأسابيع 1 إلى 4")).toEqual({ weekFrom: 1, weekTo: 4 });
    expect(parseWeeks("الأسبوع 8")).toEqual({ weekFrom: 8, weekTo: 8 });
    expect(() => parseWeeks("أول شهر")).toThrow();
    expect(parseSetUnit("مجموعات")).toBe("sets");
    expect(parseSetUnit("جولات")).toBe("rounds");
    expect(parseSetUnit("مرة")).toBe("times");
    expect(parseSetUnit("مرات")).toBe("times");
    expect(() => parseSetUnit("لفّات")).toThrow();
    expect(parseKind("قوة")).toBe("strength");
    expect(parseKind("صحة الكتف")).toBe("shoulder_health");
    expect(parseKind("شيء جديد")).toBe("other");
  });

  it("تحويل معرّفات العضلات", () => {
    expect(OWNER_MUSCLE_ID_MAP).toEqual({
      fdelt: "front_delts",
      sdelt: "side_delts",
      rdelt: "rear_delts",
      midback: "upper_back",
      lowback: "lower_back",
      hams: "hamstrings",
    });
    expect(mapMuscleId("fdelt")).toBe("front_delts");
    expect(mapMuscleId("chest")).toBe("chest");
    expect(() => mapMuscleId("pecs")).toThrow();
  });
});
