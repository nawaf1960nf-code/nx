import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EQUIPMENT, MUSCLES } from "@/lib/domain/types";
import { getExercise, getExerciseEntry, loadExerciseIndex, loadOwnerProgramMap, resolveExerciseId } from "@/lib/exercises";
import type { ExerciseDetailChunk } from "@/lib/exercises";

const ROOT = process.cwd();
const readJson = <T,>(rel: string): T => JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;

const CATEGORIES = ["strength", "conditioning", "stretch", "mobility", "plyometric"];
const LEVELS = ["beginner", "intermediate", "advanced"];
const PLACES = ["gym", "home", "outdoor"];
const JOINTS = ["shoulder", "elbow", "wrist", "neck", "upper_back", "lower_back", "hip", "knee", "ankle"];
const LOAD_TYPES = ["barbell_total", "dumbbell_each", "machine", "cable", "bodyweight", "bodyweight_plus", "assisted", "band", "time", "distance"];
const ARABIC = /[\u0621-\u064A]/;

const details = (): ExerciseDetailChunk => {
  const dir = join(ROOT, "data/exercises/detail");
  return Object.assign({}, ...readdirSync(dir).map((f) => readJson<ExerciseDetailChunk>(`data/exercises/detail/${f}`)));
};

describe("مكتبة التمارين: سلامة البيانات", () => {
  it("المعرفات فريدة وبصيغة kebab-case", async () => {
    const all = await loadExerciseIndex();
    expect(all.length).toBeGreaterThan(900);
    const ids = all.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("كل الحقول من القيم المسموحة في types.ts", async () => {
    const muscles: readonly string[] = MUSCLES;
    const equipment: readonly string[] = EQUIPMENT;
    for (const e of await loadExerciseIndex()) {
      expect(e.primary.length, e.id).toBeGreaterThan(0);
      for (const m of [...e.primary, ...e.secondary]) expect(muscles, e.id).toContain(m);
      expect(e.secondary.filter((m) => e.primary.includes(m)), e.id).toEqual([]);
      expect(e.equipment.length, e.id).toBeGreaterThan(0);
      for (const q of e.equipment) expect(equipment, e.id).toContain(q);
      for (const j of e.stressedJoints) expect(JOINTS, e.id).toContain(j);
      expect(e.places.length, e.id).toBeGreaterThan(0);
      for (const p of e.places) expect(PLACES, e.id).toContain(p);
      expect(CATEGORIES, e.id).toContain(e.category);
      expect(LEVELS, e.id).toContain(e.level);
      expect(LOAD_TYPES, e.id).toContain(e.loadType);
      expect(["compound", "isolation"], e.id).toContain(e.mechanic);
    }
  });

  it("لكل تمرين اسم عربي حقيقي واسم إنجليزي", async () => {
    for (const e of await loadExerciseIndex()) {
      expect(e.name.ar, e.id).toMatch(ARABIC);
      expect(e.name.en.trim().length, e.id).toBeGreaterThan(1);
    }
  });

  it("المعرفات المشار إليها (أسهل/أصعب/بدائل) موجودة ولا تشير للتمرين نفسه", async () => {
    const all = await loadExerciseIndex();
    const ids = new Set(all.map((e) => e.id));
    for (const e of all) {
      for (const ref of [e.easierId, e.harderId, ...(e.alternativeIds ?? [])]) {
        if (ref === undefined) continue;
        expect(ids.has(ref), `${e.id} -> ${ref}`).toBe(true);
        expect(ref, e.id).not.toBe(e.id);
      }
    }
  });

  it("كل صورة مسجلة موجودة على القرص، ولها مصدر ورخصة", async () => {
    let files = 0;
    for (const e of await loadExerciseIndex()) {
      for (const img of e.media.images) {
        expect(img).toBe(`/exercises/${e.id}/${e.media.images.indexOf(img)}.jpg`);
        expect(existsSync(join(ROOT, "public", img)), img).toBe(true);
        files += 1;
      }
      if (e.media.images.length) {
        expect(e.media.imageSource, e.id).toBeTruthy();
        expect(e.media.imageLicense, e.id).toBeTruthy();
      } else {
        expect(e.review.image, e.id).toBe(false);
      }
    }
    expect(files).toBeGreaterThan(1500);
  });

  it("لا فيديو ولا معرف يوتيوب لأي تمرين", async () => {
    for (const e of await loadExerciseIndex()) {
      expect(e.review.video, e.id).toBe(false);
      expect(e.media.youtubeId, e.id).toBeUndefined();
      expect(e.media.youtubeChannel, e.id).toBeUndefined();
    }
  });

  it("المراجَع نصه كامل بالعربي والإنجليزي؛ وغير المراجَع بلا نص عربي مختلق", async () => {
    const d = details();
    let reviewed = 0;
    for (const e of await loadExerciseIndex()) {
      const x = d[e.id];
      expect(x, e.id).toBeDefined();
      expect(e.review.text, e.id).toBe(e.review.muscles);
      if (e.review.text) {
        reviewed += 1;
        expect(x.steps?.ar.length, e.id).toBeGreaterThanOrEqual(3);
        expect(x.steps?.en.length, e.id).toBe(x.steps?.ar.length);
        expect(x.mistakes?.ar.length, e.id).toBeGreaterThanOrEqual(2);
        expect(x.mistakes?.en.length, e.id).toBe(x.mistakes?.ar.length);
        for (const s of [...(x.steps?.ar ?? []), ...(x.mistakes?.ar ?? [])]) expect(s, e.id).toMatch(ARABIC);
        expect(x.breathing?.ar, e.id).toMatch(ARABIC);
        expect(x.breathing?.en, e.id).toBeTruthy();
        expect(e.popularity, e.id).toBeGreaterThan(0);
        expect(e.alternativeIds?.length ?? 0, e.id).toBeGreaterThan(0);
      } else {
        expect(x.steps?.ar ?? [], e.id).toEqual([]);
        expect(x.mistakes, e.id).toBeUndefined();
      }
    }
    expect(reviewed).toBeGreaterThanOrEqual(200);
  });

  it("getExercise يعيد شكل Exercise كاملًا ويحل المعرفات القديمة ومعرفات المصدر", async () => {
    const ex = await getExercise("lat-pulldown");
    expect(ex?.name.ar).toBe("سحب أمامي");
    expect(ex?.steps?.ar.length).toBeGreaterThanOrEqual(3);
    expect(ex && "mechanic" in ex).toBe(false);
    expect(await resolveExerciseId("farmers-walk")).toBe("farmer-s-carry");
    expect(await resolveExerciseId("Farmers_Walk")).toBe("farmer-s-carry");
    expect(await resolveExerciseId("Barbell_Bench_Press_-_Medium_Grip")).toBe("barbell-bench-press-medium-grip");
    expect(await getExercise("no-such-exercise")).toBeUndefined();
  });
});

interface OwnerExercise {
  id: string;
  nameAr: string;
  nameEn: string;
  cueAr: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  alternative?: { nameAr: string; nameEn: string } | null;
  barbellOptionFromWeek5?: { nameAr: string; nameEn: string; cueAr?: string } | null;
}
interface OwnerProgram {
  days: { groups: { exercises: OwnerExercise[] }[] }[];
}
const OWNER_MUSCLE: Record<string, string> = {
  fdelt: "front_delts", sdelt: "side_delts", rdelt: "rear_delts", midback: "upper_back", lowback: "lower_back", hams: "hamstrings",
};

describe("مكتبة التمارين: برنامج المالك", () => {
  const program = readJson<OwnerProgram>("data/programs/program.json");
  const items = program.days.flatMap((d) => d.groups.flatMap((g) => g.exercises));
  const first = new Map<string, OwnerExercise>();
  for (const o of items) if (!first.has(o.id)) first.set(o.id, o);

  it("كل تمرين في البرنامج موجود بمعرفه نفسه واسمه وعضلاته، ومراجَع بالكامل", async () => {
    expect(first.size).toBe(52);
    for (const [id, o] of first) {
      const e = await getExerciseEntry(id);
      expect(e, id).toBeDefined();
      expect(e?.id).toBe(id);
      expect(e?.name).toEqual({ ar: o.nameAr, en: o.nameEn });
      expect(e?.primary, id).toEqual([...new Set(o.primaryMuscles.map((m) => OWNER_MUSCLE[m] ?? m))]);
      const primary = e?.primary ?? [];
      const secondary = [...new Set(o.secondaryMuscles.map((m) => OWNER_MUSCLE[m] ?? m))].filter((m) => !primary.some((p) => p === m));
      expect(e?.secondary, id).toEqual(secondary);
      expect(e?.review.muscles && e?.review.text, id).toBe(true);
      const full = await getExercise(id);
      expect(full?.steps?.ar[0], id).toBe(o.cueAr);
      expect(full?.steps?.ar.length, id).toBeGreaterThanOrEqual(3);
    }
  });

  it("كل بديل وكل خيار بار في البرنامج يُحل عبر owner-program-map إلى تمرين موجود ومراجَع", async () => {
    const map = await loadOwnerProgramMap();
    expect(Object.keys(map).sort()).toEqual([...first.keys()].sort());
    for (const o of items) {
      const link = map[o.id];
      expect(link, o.id).toBeDefined();
      if (o.alternative) {
        expect(link.alternativeId, o.id).toBeTruthy();
        const alt = await getExerciseEntry(link.alternativeId ?? "");
        expect(alt, `${o.id} -> ${link.alternativeId}`).toBeDefined();
        expect(alt?.id).toBe(link.alternativeId);
        expect(alt?.review.text, alt?.id).toBe(true);
        expect(alt?.id, o.id).not.toBe(o.id);
      } else {
        expect(link.alternativeId, o.id).toBeNull();
      }
      if (o.barbellOptionFromWeek5) {
        expect(link.barbellOptionId, o.id).toBeTruthy();
        const bar = await getExerciseEntry(link.barbellOptionId ?? "");
        expect(bar, `${o.id} -> ${link.barbellOptionId}`).toBeDefined();
        expect(bar?.equipment, bar?.id).toContain("barbell");
        expect(bar?.loadType).toBe("barbell_total");
        expect(bar?.name.ar).toBe(o.barbellOptionFromWeek5.nameAr);
        expect(bar?.review.text, bar?.id).toBe(true);
      } else {
        expect(link.barbellOptionId, o.id).toBeNull();
      }
    }
  });

  it("أنواع الحمل لتمارين المالك حسب الاتفاق", async () => {
    const load = async (id: string) => (await getExerciseEntry(id))?.loadType;
    for (const id of ["farmer-s-carry", "suitcase-carry", "sled-push", "sled-pull-rope", "row-intervals", "rower", "walking-lunges"]) expect(await load(id), id).toBe("distance");
    for (const id of ["side-plank", "skierg-intervals", "air-bike-intervals", "strides", "brisk-walk", "cool-down-walk", "run-walk-progression", "easy-row", "incline-treadmill-walk"]) expect(await load(id), id).toBe("time");
    expect(await load("dumbbell-lateral-raise")).toBe("dumbbell_each");
    for (const id of ["chest-press-machine", "leg-press", "hack-squat-machine", "reverse-pec-deck"]) expect(await load(id), id).toBe("machine");
    for (const id of ["lat-pulldown", "cable-curl", "cable-crunch", "pallof-press"]) expect(await load(id), id).toBe("cable");
    for (const id of ["incline-smith-press", "smith-machine-romanian-deadlift"]) {
      const e = await getExerciseEntry(id);
      expect(e?.loadType, id).toBe("barbell_total");
      expect(e?.equipment, id).toContain("smith");
    }
  });
});
