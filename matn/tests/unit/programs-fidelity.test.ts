/**
 * اختبار التطابق: برنامج المالك بعد التحويل يحمل كل ما في الملف الخام، بلا نقص ولا تغيير.
 * المقارنة هنا بمحلّلات مستقلة عن lib/programs/parse حتى لا يُخفي خطأ في المحلّل نفسه.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MuscleId, Program, ProgramItem } from "@/lib/domain/types";
import { MUSCLES } from "@/lib/domain/types";
import { validateProgram } from "@/lib/engine";
import { loadExerciseLibrary, loadOwnerProgramMap } from "@/lib/exercises";
import {
  getBuiltinPrograms,
  getProgram,
  intentionallyUnmapped,
  interpretations,
  mappedRawPaths,
  OWNER_PROGRAM_ID,
  ownerProgram,
  type OwnerExerciseLinks,
} from "@/lib/programs";

interface RawExercise {
  id: string;
  nameAr: string;
  nameEn: string;
  typeAr: string;
  sets: number;
  setLabelAr: string;
  target: string;
  targetUnitAr: string;
  restAr: string | null;
  warmupSets: boolean;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  cueAr: string;
  supersetNoteAr: string | null;
  alternative: { nameAr: string; nameEn: string };
  barbellOptionFromWeek5: { nameAr: string; nameEn: string; cueAr: string } | null;
}
interface RawFile {
  schemaVersion: number;
  language: string;
  muscles: { id: string; nameAr: string }[];
  days: {
    order: number;
    key: string;
    titleAr: string;
    shortAr: string;
    durationAr: string;
    introAr: string;
    coachNoteAr: string;
    mobility: { nameAr: string; doseAr: string }[];
    groups: { nameAr: string; noteAr: string | null; exercises: RawExercise[] }[];
  }[];
  phases: { weeksAr: string; nameAr: string; itemsAr: string[] }[];
  tips: { titleAr: string; bodyAr: string }[];
}

// يُقرأ من القرص مباشرة (لا عبر import) حتى تكون المقارنة مع بايتات الملف نفسها.
const raw = JSON.parse(readFileSync(path.resolve(__dirname, "../../data/programs/program.json"), "utf8")) as RawFile;
const program = getProgram(OWNER_PROGRAM_ID) as Program;

const rawEntries = raw.days.flatMap((d) => d.groups.flatMap((g) => g.exercises.map((e) => ({ day: d.key, e }))));
const items = program.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((it) => ({ day: d.id, it, block: b }))));

/** تحويل معرّفات العضلات، مكتوب هنا باستقلال عن المحوّل. */
const MUSCLE_MAP: Record<string, MuscleId> = {
  chest: "chest",
  fdelt: "front_delts",
  sdelt: "side_delts",
  rdelt: "rear_delts",
  traps: "traps",
  biceps: "biceps",
  triceps: "triceps",
  forearms: "forearms",
  abs: "abs",
  obliques: "obliques",
  lats: "lats",
  midback: "upper_back",
  lowback: "lower_back",
  glutes: "glutes",
  quads: "quads",
  hams: "hamstrings",
  adductors: "adductors",
  calves: "calves",
};

function expectedRest(restAr: string | null): { sec: number; range?: { min: number; max: number } } {
  if (restAr === null) return { sec: 0 };
  const [num, unit] = restAr.split(" ");
  const f = unit === "د" ? 60 : unit === "ث" ? 1 : NaN;
  const parts = num.split("-").map(Number);
  if (parts.length === 2) return { sec: parts[0] * f, range: { min: parts[0] * f, max: parts[1] * f } };
  return { sec: parts[0] * f };
}

function targetNumbers(it: ProgramItem): [number, number] {
  const t = it.target;
  if (t.kind === "reps") return [t.min, t.max];
  if (t.kind === "distance") return [t.meters, t.maxMeters ?? t.meters];
  if (t.kind === "time") return [t.seconds, t.maxSeconds ?? t.seconds];
  throw new Error("amrap غير متوقع في برنامج المالك");
}

describe("برنامج المالك: الهيكل", () => {
  it("برنامج المالك أول البرامج المضمّنة، بمعرّفه، ويجتاز فحص المحرك", async () => {
    expect(getBuiltinPrograms()[0]?.id).toBe("owner-16w");
    expect(getBuiltinPrograms().filter((p) => p.source === "owner")).toHaveLength(1);
    expect(getProgram("nope")).toBeUndefined();
    expect(program.id).toBe("owner-16w");
    expect(program.source).toBe("owner");
    expect(program.weeks).toBe(16);
    expect(program.daysPerWeek).toBe(6);
    expect(program.defaultWeek).toEqual(["u1", "l1", "aero", "fn", "u2", "l2", null]);
    expect(program.defaultWeekBase).toBe("start");
    const lib = await loadExerciseLibrary();
    expect(validateProgram(program, new Set(lib.all().map((e) => e.id)))).toEqual([]);
  });

  it("6 أيام بنفس الترتيب والنصوص", () => {
    expect(raw.days).toHaveLength(6);
    expect(program.days).toHaveLength(6);
    raw.days.forEach((rd, i) => {
      const d = program.days[i];
      expect(d.id).toBe(rd.key);
      expect(d.order).toBe(rd.order);
      expect(d.name.ar).toBe(rd.titleAr);
      expect(d.shortName?.ar).toBe(rd.shortAr);
      expect(d.durationText?.ar).toBe(rd.durationAr);
      expect(d.intro?.ar).toBe(rd.introAr);
      expect(d.coachNote?.ar).toBe(rd.coachNoteAr);
      const nums = rd.durationAr.match(/\d+/g)?.map(Number) ?? [];
      expect(d.estMinutesRange).toEqual({ min: nums[0], max: nums[1] });
      expect(d.estMinutes).toBe((nums[0] + nums[1]) / 2);
      expect(d.name.en).not.toBe("");
      expect(d.shortName?.en).not.toBe("");
    });
  });

  it("كل تمارين الإطالة موجودة (18) بالاسم والجرعة", () => {
    const rawMob = raw.days.flatMap((d) => d.mobility);
    const mob = program.days.flatMap((d) => d.mobility ?? []);
    expect(rawMob).toHaveLength(18);
    expect(mob.map((m) => [m.name.ar, m.dose.ar])).toEqual(rawMob.map((m) => [m.nameAr, m.doseAr]));
    raw.days.forEach((rd, i) => expect(program.days[i].mobility).toHaveLength(rd.mobility.length));
  });

  it("المجموعات (22) بأسمائها وملاحظاتها، وتغطي كل البلوكات بالترتيب", () => {
    const rawGroups = raw.days.flatMap((d) => d.groups);
    const sections = program.days.flatMap((d) => d.sections ?? []);
    expect(rawGroups).toHaveLength(22);
    expect(sections.map((s) => [s.name.ar, s.note?.ar ?? null])).toEqual(rawGroups.map((g) => [g.nameAr, g.noteAr]));
    for (const s of sections) expect(s.name.en).not.toBe("");
    for (const d of program.days) {
      expect((d.sections ?? []).flatMap((s) => s.blockIds)).toEqual(d.blocks.map((b) => b.id));
    }
    raw.days.forEach((rd, di) => {
      rd.groups.forEach((g, gi) => {
        const day = program.days[di];
        const ids = new Set(day.sections?.[gi].blockIds);
        const inSection = day.blocks.filter((b) => ids.has(b.id)).flatMap((b) => b.items.map((it) => it.exerciseId));
        expect(inSection).toEqual(g.exercises.map((e) => e.id));
      });
    });
  });
});

describe("برنامج المالك: التمارين", () => {
  it("55 بندًا و52 تمرينًا فريدًا بنفس الترتيب، ولا بند ناقص ولا زائد", () => {
    expect(rawEntries).toHaveLength(55);
    expect(new Set(rawEntries.map((r) => r.e.id)).size).toBe(52);
    expect(items).toHaveLength(55);
    expect(items.map((x) => `${x.day}/${x.it.exerciseId}`)).toEqual(rawEntries.map((r) => `${r.day}/${r.e.id}`));
    expect(new Set(items.map((x) => x.it.id)).size).toBe(55);
    expect(new Set(program.days.flatMap((d) => d.blocks.map((b) => b.id))).size).toBe(program.days.flatMap((d) => d.blocks).length);
  });

  it("كل بند: المجموعات والهدف والراحة والعضلات والنصوص مطابقة", () => {
    rawEntries.forEach(({ e }, i) => {
      const it = items[i].it;
      const where = `${items[i].day}/${e.id}`;
      expect(it.sets, where).toBe(e.sets);
      expect(it.name, where).toEqual({ ar: e.nameAr, en: e.nameEn });
      expect(it.cue?.ar, where).toBe(e.cueAr);
      expect(Buffer.from(it.cue?.ar ?? "").equals(Buffer.from(e.cueAr)), where).toBe(true);
      expect(it.kindLabel?.ar, where).toBe(e.typeAr);
      expect(it.kindLabel?.en, where).not.toBe("");
      expect(it.kind, where).not.toBe("other");
      expect(it.warmupSets, where).toBe(e.warmupSets);
      expect(it.source, where).toEqual({
        target: e.target,
        targetUnitAr: e.targetUnitAr,
        restAr: e.restAr,
        setLabelAr: e.setLabelAr,
        typeAr: e.typeAr,
      });

      // أرقام الهدف
      const [lo, hi] = e.target.split("-").map(Number);
      const u = e.targetUnitAr;
      const factor = u.startsWith("دقيقة") || u.startsWith("دقائق") ? 60 : 1;
      expect(targetNumbers(it), where).toEqual([lo * factor, (hi ?? lo) * factor]);
      const kind = u.startsWith("متر") ? "distance" : u.startsWith("ثانية") || factor === 60 ? "time" : "reps";
      expect(it.target.kind, where).toBe(kind);
      const side = u.includes("لكل جهة") ? "side" : u.includes("لكل رجل") ? "leg" : u.includes("لكل يد") ? "hand" : undefined;
      expect("perSide" in it.target ? it.target.perSide : undefined, where).toBe(side);
      expect(it.target.kind === "time" ? it.target.approx === true : false, where).toBe(u.includes("تقريبًا"));

      // الراحة
      const rest = expectedRest(e.restAr);
      expect(it.restSec, where).toBe(rest.sec);
      expect(it.restRangeSec, where).toEqual(rest.range);

      // العضلات
      expect(it.primaryMuscles, where).toEqual(e.primaryMuscles.map((m) => MUSCLE_MAP[m]));
      expect(it.secondaryMuscles, where).toEqual(e.secondaryMuscles.map((m) => MUSCLE_MAP[m]));
      for (const m of [...(it.primaryMuscles ?? []), ...(it.secondaryMuscles ?? [])]) expect(MUSCLES, where).toContain(m);

      // تسمية العدّ
      const unit = e.setLabelAr === "مجموعات" ? "sets" : e.setLabelAr === "جولات" ? "rounds" : "times";
      expect(["مجموعات", "جولات", "مرة", "مرات"], where).toContain(e.setLabelAr);
      expect(it.setUnit, where).toBe(unit);
    });
  });

  it("أمثلة محسوبة يدويًا للراحة والهدف", () => {
    const by = (id: string) => items.find((x) => x.it.id === id)!.it;
    expect(by("u1.chest-press-machine").restSec).toBe(120);
    expect(by("u1.chest-press-machine").restRangeSec).toEqual({ min: 120, max: 180 });
    expect(by("u1.chest-press-machine").target).toEqual({ kind: "reps", min: 6, max: 8 });
    expect(by("l1.hack-squat-machine").restSec).toBe(180);
    expect(by("u1.lateral-raise-machine").restSec).toBe(60);
    expect(by("u1.lateral-raise-machine").restRangeSec).toBeUndefined();
    expect(by("aero.brisk-walk").restSec).toBe(0);
    expect(by("l1.side-plank").target).toEqual({ kind: "time", seconds: 30, maxSeconds: 45, perSide: "side" });
    expect(by("l2.incline-treadmill-walk").target).toEqual({ kind: "time", seconds: 1200, maxSeconds: 1500 });
    expect(by("fn.cool-down-walk").target).toEqual({ kind: "time", seconds: 480, maxSeconds: 600 });
    expect(by("aero.run-walk-progression").target).toEqual({ kind: "time", seconds: 1800, approx: true });
    expect(by("fn.suitcase-carry").target).toEqual({ kind: "distance", meters: 30, perSide: "hand" });
    expect(by("l2.single-leg-leg-press").target).toEqual({ kind: "reps", min: 10, max: 12, perSide: "leg" });
    expect(by("aero.dead-bug").target).toEqual({ kind: "reps", min: 8, max: 8, perSide: "side" });
    expect(by("fn.burpees").target).toEqual({ kind: "reps", min: 8, max: 10 });
    expect(by("u1.row-intervals").target).toEqual({ kind: "distance", meters: 250 });
    expect(by("u2.air-bike-intervals").restSec).toBe(100);
  });

  it("كل معرّف تمرين وبديل وخيار بار موجود في المكتبة، والبدائل بتسميتها الحرفية", async () => {
    const lib = await loadExerciseLibrary();
    const map = await loadOwnerProgramMap();
    rawEntries.forEach(({ e }, i) => {
      const it = items[i].it;
      expect(lib.has(it.exerciseId), it.exerciseId).toBe(true);
      expect(it.alternatives).toHaveLength(1);
      const alt = it.alternatives![0];
      expect(alt.name).toEqual({ ar: e.alternative.nameAr, en: e.alternative.nameEn });
      expect(alt.exerciseId).toBe(map[e.id].alternativeId);
      expect(lib.has(alt.exerciseId), alt.exerciseId).toBe(true);
      expect(it.alternativeIds).toEqual([alt.exerciseId]);
      expect(alt.exerciseId).not.toBe(it.exerciseId);

      if (e.barbellOptionFromWeek5 === null) {
        expect(it.variants).toBeUndefined();
      } else {
        expect(it.variants).toHaveLength(1);
        const v = it.variants![0];
        expect(v.name).toEqual({ ar: e.barbellOptionFromWeek5.nameAr, en: e.barbellOptionFromWeek5.nameEn });
        expect(v.cue.ar).toBe(e.barbellOptionFromWeek5.cueAr);
        expect(v.fromWeek).toBe(5);
        expect(v.kind).toBe("barbell");
        expect(v.condition).toBe("clean_technique");
        expect(v.exerciseId).toBe(map[e.id].barbellOptionId);
        expect(lib.has(v.exerciseId), v.exerciseId).toBe(true);
        expect(lib.get(v.exerciseId)?.equipment).toContain("barbell");
      }
    });
    const withBarbell = items.filter((x) => x.it.variants).map((x) => x.it.id);
    expect(withBarbell).toEqual(["u1.chest-press-machine", "l1.hack-squat-machine", "l2.smith-machine-romanian-deadlift"]);
  });

  it("السوبر ست في موضعين بالضبط، كل واحد مع التمرين الذي بعده", () => {
    const rawSs = rawEntries.filter((r) => r.e.supersetNoteAr !== null);
    expect(rawSs).toHaveLength(2);
    const blocks = program.days.flatMap((d) => d.blocks);
    const ss = blocks.filter((b) => b.type === "superset");
    expect(ss.map((b) => b.items.map((it) => it.id))).toEqual([
      ["u1.cable-triceps-pushdown-rope", "u1.cable-curl"],
      ["u2.overhead-cable-extension", "u2.preacher-curl-machine"],
    ]);
    expect(ss.map((b) => [b.rounds, b.restSec])).toEqual([
      [3, 60],
      [2, 60],
    ]);
    rawEntries.forEach(({ e }, i) => {
      expect(items[i].it.supersetNote?.ar ?? null).toBe(e.supersetNoteAr);
      if (e.supersetNoteAr !== null) {
        expect(items[i].block.type).toBe("superset");
        expect(items[i].block.items[0]).toBe(items[i].it);
        expect(items[i].block.items[1]).toBe(items[i + 1].it);
      }
    });
  });

  it("الدائرة: 7 محطات، الراحة بين الجولات 2 إلى 3 دقائق، ويُسجَّل زمنها", () => {
    const circuits = program.days.flatMap((d) => d.blocks).filter((b) => b.type === "circuit");
    expect(circuits).toHaveLength(1);
    const c = circuits[0];
    expect(c.id).toBe("fn.circuit");
    expect(c.items.map((it) => it.exerciseId)).toEqual([
      "sled-push",
      "sled-pull-rope",
      "farmer-s-carry",
      "rower",
      "wall-balls",
      "walking-lunges",
      "burpees",
    ]);
    expect(c.rounds).toBe(5);
    expect(c.restBetweenRoundsSec).toBe(120);
    expect(c.restBetweenRoundsRangeSec).toEqual({ min: 120, max: 180 });
    expect(c.recordTotalTime).toBe(true);
    expect(c.items.every((it) => it.restSec === 0)).toBe(true);
    expect(c.note?.ar).toBe(raw.days[3].groups[1].noteAr);
  });

  it("بلوكات الفترات: عمل وراحة وجولات كما في الملف", () => {
    const iv = program.days.flatMap((d) => d.blocks).filter((b) => b.type === "interval");
    expect(iv.map((b) => [b.id, b.rounds, b.workSec, b.restSec])).toEqual([
      ["u1.iv.farmer-s-carry", 4, undefined, 90],
      ["u1.iv.row-intervals", 4, undefined, 90],
      ["l1.iv.skierg-intervals", 6, 40, 80],
      ["aero.iv.strides", 6, 20, 60],
      ["u2.iv.air-bike-intervals", 6, 20, 100],
    ]);
    expect(items.find((x) => x.it.id === "aero.strides")!.it.fromWeek).toBe(9);
    expect(items.filter((x) => x.it.fromWeek !== undefined)).toHaveLength(1);
  });
});

describe("برنامج المالك: المراحل والنصائح والعضلات", () => {
  it("6 مراحل تغطي 16 أسبوعًا، وكل بنودها حرفية", () => {
    expect(raw.phases).toHaveLength(6);
    expect(program.phases).toHaveLength(6);
    expect(program.phases.map((p) => [p.weekFrom, p.weekTo])).toEqual([
      [1, 4],
      [5, 7],
      [8, 8],
      [9, 12],
      [13, 15],
      [16, 16],
    ]);
    expect(program.phases.map((p) => p.deload === true)).toEqual([false, false, true, false, false, true]);
    let total = 0;
    raw.phases.forEach((rp, i) => {
      const p = program.phases[i];
      expect(p.name.ar).toBe(rp.nameAr);
      expect(p.name.en).not.toBe("");
      expect(p.weeksText?.ar).toBe(rp.weeksAr);
      expect(p.itemsText?.map((t) => t.ar)).toEqual(rp.itemsAr);
      rp.itemsAr.forEach((txt, k) => expect(Buffer.from(p.itemsText![k].ar).equals(Buffer.from(txt))).toBe(true));
      for (const n of p.nutritionNotes ?? []) expect(rp.itemsAr).toContain(n.ar);
      total += rp.itemsAr.length;
    });
    expect(total).toBe(31);
    expect(program.phases.map((p) => p.nutritionNotes?.length)).toEqual([1, 1, 1, 1, 1, 2]);
  });

  it("8 نصائح و18 عضلة", () => {
    expect(program.tips?.map((t) => [t.title.ar, t.body.ar])).toEqual(raw.tips.map((t) => [t.titleAr, t.bodyAr]));
    expect(program.tips).toHaveLength(8);
    expect(program.muscles).toHaveLength(18);
    expect(program.muscles?.map((m) => [m.sourceId, m.name.ar, m.id])).toEqual(raw.muscles.map((m) => [m.id, m.nameAr, MUSCLE_MAP[m.id]]));
    for (const m of program.muscles ?? []) {
      expect(MUSCLES).toContain(m.id);
      expect(m.name.en).not.toBe("");
    }
    expect(program.sourceLanguage).toBe(raw.language);
    expect(program.sourceSchemaVersion).toBe(raw.schemaVersion);
  });

  it("قائمة التفسيرات معروضة، بمعرّفات فريدة ونص بالعربي والإنجليزي، ومصدرها موجود في الملف", () => {
    expect(interpretations.length).toBeGreaterThan(10);
    expect(program.interpretations).toEqual([...interpretations]);
    expect(new Set(interpretations.map((x) => x.id)).size).toBe(interpretations.length);
    const haystack = JSON.stringify(raw);
    for (const x of interpretations) {
      expect(x.text.ar.length).toBeGreaterThan(10);
      expect(x.text.en.length).toBeGreaterThan(10);
      if (x.sourceAr !== null) expect(haystack.includes(JSON.stringify(x.sourceAr).slice(1, -1)), x.id).toBe(true);
    }
  });
});

describe("برنامج المالك: لا حقل مهمل", () => {
  function walk(value: unknown, pathKey: string, out: Map<string, unknown[]>): void {
    if (Array.isArray(value)) {
      for (const v of value) walk(v, `${pathKey}[]`, out);
    } else if (value !== null && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, pathKey ? `${pathKey}.${k}` : k, out);
    } else {
      const list = out.get(pathKey) ?? [];
      list.push(value);
      out.set(pathKey, list);
    }
  }

  const rawLeaves = new Map<string, unknown[]>();
  walk(raw, "", rawLeaves);

  it("كل مسار في الملف الخام إما منقول أو مذكور في intentionallyUnmapped", () => {
    const known = new Set([...Object.keys(mappedRawPaths), ...intentionallyUnmapped]);
    const unknown = [...rawLeaves.keys()].filter((p) => !known.has(p));
    expect(unknown).toEqual([]);
    // ولا مسار في الجدول غير موجود في الملف (جدول قديم).
    const stale = Object.keys(mappedRawPaths).filter((p) => !rawLeaves.has(p));
    expect(stale).toEqual([]);
    expect(intentionallyUnmapped).toEqual([]);
    for (const p of intentionallyUnmapped) expect(Object.keys(mappedRawPaths)).not.toContain(p);
  });

  it("كل نص في الملف الخام موجود حرفيًا في البرنامج المحوَّل", () => {
    const outLeaves = new Map<string, unknown[]>();
    walk(program, "", outLeaves);
    const outStrings = new Set<unknown>();
    for (const list of outLeaves.values()) for (const v of list) if (typeof v === "string") outStrings.add(v);
    const missing: string[] = [];
    for (const [p, list] of rawLeaves) {
      for (const v of list) if (typeof v === "string" && !outStrings.has(v)) missing.push(`${p}: ${v}`);
    }
    expect(missing).toEqual([]);
  });

  it("المحوّل دالة صافية: نفس الدخل = نفس الخرج، والملف الخام لا يتغير", async () => {
    const links = (await loadOwnerProgramMap()) as OwnerExerciseLinks;
    const before = JSON.stringify(raw);
    const a = ownerProgram(raw, links);
    const b = ownerProgram(JSON.parse(before), links);
    expect(JSON.stringify(raw)).toBe(before);
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(JSON.parse(JSON.stringify(program)));
  });
});
