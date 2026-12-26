import { describe, expect, it } from "vitest";
import type { EquipmentId } from "@/lib/domain/types";
import { alternativesFor, byMuscles, loadExerciseLibrary, normalizeSearchText, searchExercises, searchTokens } from "@/lib/exercises";

const ids = async (q: string, n = 10): Promise<string[]> => (await searchExercises(q, { limit: n })).map((e) => e.id);

describe("توحيد النص العربي", () => {
  it("يزيل التشكيل والتطويل ويوحّد الهمزات والتاء المربوطة والألف المقصورة", () => {
    expect(normalizeSearchText("عُقْلَة")).toBe("عقله");
    expect(normalizeSearchText("عقلــــة")).toBe("عقله");
    expect(normalizeSearchText("أكتاف إطالة آلة")).toBe("اكتاف اطاله اله");
    expect(normalizeSearchText("أعلى")).toBe("اعلي");
  });
  it("يحوّل الأرقام العربية والفارسية إلى لاتينية ويوحّد الإنجليزي", () => {
    expect(normalizeSearchText("٩٠/٩٠")).toBe("90 90");
    expect(normalizeSearchText("۱۲ دقيقة")).toBe("12 دقيقه");
    expect(normalizeSearchText("  Bench-PRESS ")).toBe("bench press");
  });
  it("يزيل «ال» التعريف من كلمات الاستعلام الطويلة", () => {
    expect(searchTokens("السكوات")).toEqual(["سكوات"]);
    expect(searchTokens("البطن")).toEqual(["بطن"]);
  });
});

describe("البحث", () => {
  it("«بنش» يعيد تمارين البنش والبنش برس بالبار في المقدمة", async () => {
    const r = await ids("بنش", 8);
    expect(r).toContain("barbell-bench-press-medium-grip");
    expect(r[0]).toBe("barbell-bench-press-medium-grip");
    expect(r).toContain("dumbbell-bench-press");
  });
  it("«سكوات» و«السكوات» و squat تعيد السكوات", async () => {
    for (const q of ["سكوات", "السكوات", "squat", "SQUAT"]) {
      const r = await ids(q, 8);
      expect(r, q).toContain("barbell-squat");
      expect(r.some((id) => id.includes("squat")), q).toBe(true);
    }
    const top = await searchExercises("سكوات", { limit: 20 });
    for (const e of top) expect(`${e.name.ar} ${e.name.en} ${(e.aliases ?? []).join(" ")}`.toLowerCase()).toMatch(/سكوات|squat/);
  });
  it("«ديدلفت» بكل كتاباتها", async () => {
    for (const q of ["ديدلفت", "دِيدْلِفت", "deadlift", "ديدلفت روماني"]) {
      const r = await ids(q, 10);
      expect(r.some((id) => id.includes("deadlift")), q).toBe(true);
    }
    expect((await ids("ديدلفت روماني", 3))[0]).toMatch(/romanian-deadlift/);
    expect(await ids("ديدلفت", 10)).toContain("barbell-deadlift");
  });
  it("«عقلة» مع التاء المربوطة أو الهاء أو التشكيل", async () => {
    for (const q of ["عقلة", "عقله", "عُقلة", "العقلة"]) {
      const r = await ids(q, 6);
      expect(r[0], q).toBe("pullups");
    }
  });
  it("الأرقام العربية واللاتينية متكافئة", async () => {
    const a = await ids("إطالة الورك ٩٠/٩٠", 3);
    const b = await ids("اطاله الورك 90/90", 3);
    expect(a).toEqual(b);
    expect(a[0]).toBe("hip-90-90-stretch");
    expect((await ids("اختبار كوبر ١٢", 3))[0]).toBe("cooper-12-minute-run");
    expect((await ids("٢٤٠٠", 3))[0]).toBe("fitness-test-run-2400m");
  });
  it("أسماء المالك والمرادفات الدارجة", async () => {
    expect((await ids("سحب أمامي", 3))[0]).toBe("lat-pulldown");
    expect((await ids("حمل المزارع", 3))[0]).toBe("farmer-s-carry");
    expect(await ids("رفرفة", 10)).toContain("dumbbell-lateral-raise");
    expect(await ids("lat pulldown", 5)).toContain("lat-pulldown");
    expect(await ids("hip thrust", 5)).toContain("barbell-hip-thrust");
    expect(await ids("بلانك", 5)).toContain("plank");
  });
  it("كلمة عضلة دارجة تضيف تمارين تلك العضلة", async () => {
    const back = await searchExercises("ظهر", { limit: 12 });
    expect(back.filter((e) => e.primary.includes("lats") || e.primary.includes("upper_back")).length).toBeGreaterThanOrEqual(8);
    const chest = await searchExercises("صدر", { limit: 10 });
    for (const e of chest) expect(e.primary).toContain("chest");
  });
  it("استعلام بلا نتائج يعيد قائمة فارغة، والفارغ يعيد الأشهر أولًا", async () => {
    expect(await ids("zzzzqqqq")).toEqual([]);
    const all = await searchExercises("", { limit: 5 });
    expect(all.map((e) => e.popularity)).toEqual([1, 2, 3, 4, 5]);
  });
  it("الفلاتر: عضلة ومعدة ومستوى ومكان وتصنيف", async () => {
    const r = await searchExercises("", { muscles: ["chest"], primaryOnly: true, equipment: ["dumbbell"], level: "beginner", place: "gym", category: "strength" });
    expect(r.length).toBeGreaterThan(3);
    for (const e of r) {
      expect(e.primary).toContain("chest");
      expect(e.equipment).toContain("dumbbell");
      expect(e.level).toBe("beginner");
      expect(e.places).toContain("gym");
      expect(e.category).toBe("strength");
    }
    const home = await searchExercises("سكوات", { place: "home", availableEquipment: ["dumbbell"] });
    expect(home.length).toBeGreaterThan(0);
    for (const e of home) for (const q of e.equipment) expect(["dumbbell", "bodyweight"]).toContain(q);
    const stretch = await searchExercises("", { category: ["stretch", "mobility"], reviewedOnly: true });
    expect(stretch.length).toBeGreaterThan(15);
    for (const e of stretch) expect(e.review.text).toBe(true);
  });
});

describe("البدائل", () => {
  it("تحترم المعدات المتوفرة", async () => {
    const lib = await loadExerciseLibrary();
    const cases: [string, EquipmentId[]][] = [
      ["barbell-bench-press-medium-grip", ["dumbbell", "bench"]],
      ["lat-pulldown", ["pullup_bar", "band"]],
      ["leg-press", ["dumbbell"]],
      ["barbell-squat", []],
      ["chest-press-machine", ["smith", "bench"]],
    ];
    for (const [id, available] of cases) {
      const alts = await alternativesFor(id, available);
      expect(alts.length, id).toBeGreaterThan(0);
      for (const a of alts) {
        expect(a.id).not.toBe(id);
        for (const q of a.equipment) expect([...available, "bodyweight"], `${id} -> ${a.id}`).toContain(q);
      }
    }
    const base = lib.get("barbell-bench-press-medium-grip");
    const bench = await alternativesFor("barbell-bench-press-medium-grip", ["dumbbell", "bench"]);
    expect(bench[0].id).toBe("dumbbell-bench-press");
    for (const a of bench) expect(a.primary.some((m) => base?.primary.includes(m))).toBe(true);
  });
  it("بدون قائمة معدات تعيد البدائل المختارة يدويًا أولًا، وبديل المالك في المقدمة", async () => {
    const alts = await alternativesFor("chest-press-machine");
    expect(alts[0].id).toBe("smith-machine-bench-press");
    expect((await alternativesFor("lat-pulldown"))[0].id).toBe("assisted-pull-up-machine");
    expect(await alternativesFor("no-such-exercise")).toEqual([]);
    expect((await alternativesFor("farmers-walk"))[0].id).toBe("trap-bar-carry");
  });
});

describe("الترتيب حسب العضلات", () => {
  it("الأساسية قبل الثانوية، والمركّب قبل العزل، ثم الأشهر", async () => {
    const r = await byMuscles(["chest"]);
    const firstSecondary = r.findIndex((e) => !e.primary.includes("chest"));
    expect(firstSecondary).toBeGreaterThan(10);
    for (const e of r.slice(firstSecondary)) expect(e.primary).not.toContain("chest");
    const primary = r.slice(0, firstSecondary);
    const firstIsolation = primary.findIndex((e) => e.mechanic === "isolation");
    for (const e of primary.slice(firstIsolation)) expect(e.mechanic).toBe("isolation");
    expect(r[0].id).toBe("chest-press-machine");
    expect(primary.slice(0, 6).map((e) => e.id)).toContain("barbell-bench-press-medium-grip");
    const compound = primary.slice(0, firstIsolation).map((e) => e.popularity ?? Infinity);
    expect(compound).toEqual([...compound].sort((a, b) => a - b));
  });
  it("عضلتان: من يستهدف الاثنتين أساسيًا يتقدم، والفلاتر تعمل", async () => {
    const r = await byMuscles(["quads", "glutes"], { limit: 10 });
    expect(r[0].primary).toEqual(expect.arrayContaining(["quads", "glutes"]));
    const home = await byMuscles(["glutes"], { place: "home", availableEquipment: [], limit: 10 });
    expect(home.length).toBeGreaterThan(3);
    for (const e of home) expect(e.equipment).toEqual(["bodyweight"]);
    const strict = await byMuscles(["biceps"], { primaryOnly: true });
    for (const e of strict) expect(e.primary).toContain("biceps");
  });
});
