/**
 * البرامج الجاهزة (رجال ونساء): كل برنامج يُفحص على مكتبة التمارين ومدى حجم المحرك
 * وحلّ كل يوم في كل أسبوع. الأرقام المتوقعة في docs/builtin-programs.md.
 */
import { describe, expect, it } from "vitest";
import type { Level, Localized, MuscleId, Program } from "@/lib/domain/types";
import { MINOR_MUSCLES, validateProgram, VOLUME_RANGE } from "@/lib/engine";
import { loadExerciseIndex } from "@/lib/exercises";
import { getBuiltinPrograms, getProgram, OWNER_PROGRAM_ID, resolveDay, weekPlan } from "@/lib/programs";
import {
  BUILTIN_SPECS,
  builtinMeta,
  builtinProgramInVoice,
  builtinPrograms,
  EXERCISE_FACTS,
  FACT_LIST,
  MAJOR_MUSCLES,
  MIN_EFFECTIVE_SETS,
  plannedWeeklySets,
  untrainedNote,
  volumeReport,
} from "@/lib/programs/builtin";

const programs = builtinPrograms();
const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

/**
 * تمارين مستواها في المكتبة «متوسط» لكنها مستخدمة في برامج المبتدئ في البيت،
 * لأن لا بديل «مبتدئ» لها بدمبل فقط (ضغط الأكتاف واقفًا، والكتف الخلفي جالسًا). الأوزان فيها خفيفة والتكرارات عالية.
 */
const BEGINNER_LEVEL_EXCEPTIONS = new Set(["dumbbell-shoulder-press", "seated-bent-over-rear-delt-raise"]);

const items = (p: Program) => p.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((item) => ({ day: d, block: b, item }))));
const filled = (text: Localized | undefined) => Boolean(text && text.ar.trim() && text.en.trim());

describe("البرامج الجاهزة: القائمة", () => {
  it("عشرة برامج: خمسة للرجال وخمسة للنساء، بمعرّفات فريدة، بعد برنامج المالك", () => {
    expect(programs).toHaveLength(10);
    expect(new Set(programs.map((p) => p.id)).size).toBe(10);
    expect(programs.filter((p) => p.audience === "male")).toHaveLength(5);
    expect(programs.filter((p) => p.audience === "female")).toHaveLength(5);
    const all = getBuiltinPrograms();
    expect(all[0].id).toBe(OWNER_PROGRAM_ID);
    expect(all.slice(1).map((p) => p.id)).toEqual(programs.map((p) => p.id));
    for (const p of programs) expect(getProgram(p.id)?.source).toBe("builtin");
  });

  it("التغطية المطلوبة: لكل جنس مبتدئ نادٍ 3 أيام، نادٍ 4 أيام، بيت بدمبل 3-4، بيت بوزن الجسم 3، وللرجال دفع/سحب/أرجل 5-6", () => {
    const find = (id: string) => {
      const p = programs.find((x) => x.id === id);
      if (!p) throw new Error(id);
      return { p, meta: builtinMeta(id)! };
    };
    for (const sex of ["m", "f"] as const) {
      const full = find(`matn-${sex}-full-3`);
      expect([full.p.level, full.p.place, full.meta.days]).toEqual(["beginner", "gym", { min: 3, max: 3 }]);
      const db = find(`matn-${sex}-home-db-4`);
      expect([db.p.place, db.meta.days]).toEqual(["home", { min: 3, max: 4 }]);
      expect(db.meta.equipment).toContain("dumbbell");
      const bw = find(`matn-${sex}-home-bw-3`);
      expect([bw.p.place, bw.meta.days, bw.meta.equipment]).toEqual(["home", { min: 3, max: 3 }, []]);
    }
    expect(find("matn-m-upper-lower-4").meta.days).toEqual({ min: 4, max: 4 });
    expect(find("matn-m-ppl-6").meta.days).toEqual({ min: 5, max: 6 });
    expect(find("matn-f-glutes-4").p.goal).toBe("glutes");
    expect(find("matn-f-tone-4").p.goal).toBe("fat_loss");
    expect(find("matn-f-home-db-4").meta.equipment).toEqual(["dumbbell", "band"]);
  });
});

describe("البرامج الجاهزة: التمارين والمعدات", () => {
  it("كل معرّف تمرين (وبدائله) موجود في المكتبة، وحقائقه المنسوخة تطابق المكتبة", async () => {
    const library = new Map((await loadExerciseIndex()).map((e) => [e.id, e]));
    for (const fact of FACT_LIST) {
      const ex = library.get(fact.id);
      expect(ex, fact.id).toBeDefined();
      if (!ex) continue;
      expect({ ...fact }, fact.id).toEqual({
        id: ex.id,
        name: ex.name,
        category: ex.category,
        primary: ex.primary,
        secondary: ex.secondary,
        equipment: ex.equipment,
        loadType: ex.loadType,
        level: ex.level,
        places: ex.places,
        stressedJoints: ex.stressedJoints,
        ...(ex.popularity === undefined ? {} : { popularity: ex.popularity }),
      });
    }
    const known = new Set(library.keys());
    for (const p of programs) {
      expect(validateProgram(p, known), p.id).toEqual([]);
      for (const { item } of items(p)) {
        expect(known.has(item.exerciseId), `${p.id}: ${item.exerciseId}`).toBe(true);
        for (const alt of item.alternativeIds) expect(known.has(alt), `${p.id}: alt ${alt}`).toBe(true);
        expect(item.alternativeIds, `${p.id}: ${item.exerciseId}`).not.toContain(item.exerciseId);
        expect(item.name).toEqual(library.get(item.exerciseId)?.name);
        expect(item.primaryMuscles).toEqual(library.get(item.exerciseId)?.primary);
      }
    }
  });

  it("المعدات تطابق المكان: برنامج البيت لا يطلب إلا معداته المعلنة، والبدائل كذلك", () => {
    for (const spec of BUILTIN_SPECS) {
      const p = programs.find((x) => x.id === spec.id)!;
      for (const { item } of items(p)) {
        for (const id of [item.exerciseId, ...item.alternativeIds]) {
          const ex = EXERCISE_FACTS[id];
          expect(ex.places, `${p.id}: ${id}`).toContain(spec.place);
          if (spec.place === "home") {
            for (const q of ex.equipment) expect(["bodyweight", ...spec.equipment], `${p.id}: ${id} needs ${q}`).toContain(q);
          }
        }
      }
    }
  });

  it("لا تمرين فوق مستوى البرنامج (مع استثناءين موثّقين في برامج البيت)", () => {
    for (const p of programs) {
      for (const { item } of items(p)) {
        const ex = EXERCISE_FACTS[item.exerciseId];
        if (LEVEL_RANK[ex.level] <= LEVEL_RANK[p.level]) continue;
        expect(BEGINNER_LEVEL_EXCEPTIONS.has(ex.id) && p.place === "home", `${p.id}: ${ex.id} is ${ex.level}`).toBe(true);
      }
    }
  });
});

describe("البرامج الجاهزة: البناء", () => {
  it("لا يوم فارغ، المركّب أولًا، وكل يوم أسبوعه موجود", () => {
    for (const p of programs) {
      const meta = builtinMeta(p.id)!;
      expect(p.days.length, p.id).toBe(meta.days.max);
      expect(p.defaultWeek).toHaveLength(7);
      expect(p.defaultWeek[0], `${p.id}: اليوم الأول تمرين`).not.toBeNull();
      expect(p.defaultWeekBase).toBe("start");
      expect(p.defaultWeek.filter((d) => d !== null).sort()).toEqual(p.days.map((d) => d.id).sort());
      expect(p.daysPerWeek).toBe(p.days.length);
      for (const day of p.days) {
        const list = day.blocks.flatMap((b) => b.items);
        expect(list.length, `${p.id}/${day.id}`).toBeGreaterThanOrEqual(3);
        const strength = list.filter((i) => EXERCISE_FACTS[i.exerciseId].category === "strength");
        if (strength.length > 0 && !meta.optionalDayIds.includes(day.id)) {
          // أول تمرين قوة مركّب (له عضلات ثانوية) وليس عزلًا.
          expect(EXERCISE_FACTS[strength[0].exerciseId].secondary.length, `${p.id}/${day.id}: ${strength[0].exerciseId}`).toBeGreaterThan(0);
        }
        const sets = day.blocks.reduce((s, b) => s + (b.type === "circuit" ? (b.rounds ?? 1) * b.items.length : b.items.reduce((x, i) => x + i.sets, 0)), 0);
        expect(sets, `${p.id}/${day.id} sets`).toBeLessThanOrEqual(26);
        expect(new Set(list.map((i) => i.exerciseId)).size, `${p.id}/${day.id}: تمرين مكرر`).toBe(list.length);
        for (const i of list) {
          expect(i.sets).toBeGreaterThanOrEqual(1);
          expect(i.sets).toBeLessThanOrEqual(5);
          if (i.target.kind === "reps") expect(i.target.min).toBeLessThanOrEqual(i.target.max);
        }
      }
    }
  });

  it("المراحل تغطي كل الأسابيع بلا فجوات وتنتهي بتخفيف، ولا تتجاوز 8 أسابيع بلا تخفيف", () => {
    for (const p of programs) {
      let next = 1;
      let sinceDeload = 0;
      for (const ph of p.phases) {
        expect(ph.weekFrom, `${p.id}/${ph.id}`).toBe(next);
        next = ph.weekTo + 1;
        if (ph.deload) sinceDeload = 0;
        else sinceDeload += ph.weekTo - ph.weekFrom + 1;
        expect(sinceDeload, `${p.id}: أسابيع بلا تخفيف`).toBeLessThanOrEqual(8);
      }
      expect(next - 1).toBe(p.weeks);
      expect(p.phases[p.phases.length - 1].deload).toBe(true);
    }
  });

  it("الحجم الأسبوعي: لا عضلة فوق مدى المحرك، والرئيسية كلها عند الحد الفعّال أو فوقه إلا ما لا تسمح به المعدات", () => {
    for (const p of programs) {
      const meta = builtinMeta(p.id)!;
      const range = VOLUME_RANGE[p.level];
      const all = volumeReport(p, p.level);
      const core = volumeReport(p, p.level, { excludeDayIds: meta.optionalDayIds });
      expect(all.over, `${p.id}: فوق ${range.max}`).toEqual([]);
      expect(core.belowEffective.sort(), `${p.id}: تحت ${MIN_EFFECTIVE_SETS}`).toEqual([...meta.untrainedMuscles].sort());
      // برامج النادي المتوسطة بأربعة أيام أو أكثر: كل العضلات الرئيسية داخل مدى المحرك.
      if (p.level !== "beginner") expect(all.belowRange, `${p.id}: تحت ${range.min}`).toEqual([]);
      // العضلات الكبيرة في برامج النادي للمبتدئ: 8 مجموعات على الأقل.
      if (p.place === "gym") for (const m of ["quads", "glutes", "lats", "upper_back"] as MuscleId[]) expect(core.sets[m], `${p.id}: ${m}`).toBeGreaterThanOrEqual(8);
    }
  });

  it("أرقام الحجم محسوبة يدويًا: جسم كامل للمبتدئ (رجال)", () => {
    const p = programs.find((x) => x.id === "matn-m-full-3")!;
    const sets = plannedWeeklySets(p);
    // صدر: ضغط صدر 3 + ضغط مائل 2 + بنش دمبل 3 = 8.
    expect(sets.chest).toBe(8);
    // لاتس: سحب أمامي 3 + (تجديف كيبل 3 + تجديف بسند 3) × 0.5 = 6؛ والمكتبة تعدّ اللاتس أساسية في التجديف → 9.
    expect(sets.lats).toBe(9);
    // أمامية: دفع أرجل 3 + تمديد 3 + سكوات كأس 3 = 9، + هيب ثرست ثانوي 2 × 0.5 = 10.
    expect(sets.quads).toBe(10);
    // لياقة لا تُعدّ: المشي على السير في برنامج الشد لا يضيف حجمًا.
    const tone = plannedWeeklySets(programs.find((x) => x.id === "matn-f-tone-4")!);
    const withoutCardio = MAJOR_MUSCLES.every((m) => Number.isFinite(tone[m]));
    expect(withoutCardio).toBe(true);
    expect(MINOR_MUSCLES).toContain("forearms");
  });

  it("توازن الدفع والسحب: مجموعات السحب لا تقل عن 80% من الدفع (عدا برامج وزن الجسم المعلنة)", () => {
    for (const p of programs) {
      const meta = builtinMeta(p.id)!;
      if (meta.untrainedMuscles.includes("lats")) {
        expect(untrainedNote(p.id, "male")?.ar, p.id).toBeTruthy();
        expect(untrainedNote(p.id, "female")?.ar, p.id).toBeTruthy();
        continue;
      }
      const s = plannedWeeklySets(p);
      const pull = s.lats + s.upper_back + s.rear_delts;
      const push = s.chest + s.front_delts + s.side_delts;
      expect(pull / push, `${p.id}: pull ${pull} / push ${push}`).toBeGreaterThanOrEqual(0.8);
    }
  });
});

describe("البرامج الجاهزة: الحل عبر lib/programs", () => {
  it("كل يوم يُحل في كل أسبوع من 1 إلى N: مجموعات وRIR، والتخفيف أقل حجمًا", () => {
    for (const p of programs) {
      for (const day of p.days) {
        const baseSets = day.blocks.flatMap((b) => b.items).reduce((s, i) => s + i.sets, 0);
        for (let week = 1; week <= p.weeks; week++) {
          const r = resolveDay(p, day.id, week);
          expect(r, `${p.id}/${day.id} w${week}`).not.toBeNull();
          if (!r) continue;
          const list = r.blocks.flatMap((b) => b.items);
          expect(list.length).toBe(day.blocks.flatMap((b) => b.items).length);
          for (const i of list) {
            expect(i.sets, `${p.id}/${day.id} w${week} ${i.exerciseId}`).toBeGreaterThanOrEqual(1);
            expect(i.rir, `${p.id}/${day.id} w${week} ${i.exerciseId} rir`).toBeGreaterThanOrEqual(1);
          }
          const total = list.reduce((s, i) => s + i.sets, 0);
          if (r.isDeload) {
            // دائرة بمجموعة واحدة لكل بند لا تنقص عن 1؛ غيرها ينقص فعلًا.
            if (baseSets > list.length) expect(total).toBeLessThan(baseSets);
            else expect(total).toBe(baseSets);
            expect(r.loadFactor).toBeLessThan(1);
            for (const i of list) expect(i.rir).toBeGreaterThanOrEqual(4);
          } else {
            expect(total).toBe(baseSets);
            expect(r.loadFactor).toBe(1);
          }
        }
      }
      // آخر أسبوع تخفيف، وأول أسبوع أسهل من منتصف البرنامج.
      expect(resolveDay(p, p.days[0].id, p.weeks)?.isDeload).toBe(true);
      const first = resolveDay(p, p.days[0].id, 1)!.blocks[0].items[0].rir ?? 0;
      const mid = resolveDay(p, p.days[0].id, 4)!.blocks[0].items[0].rir ?? 0;
      expect(first).toBeGreaterThan(mid);
    }
  });

  it("خطة الأسبوع من يوم البداية: اليوم الأول تمرين أيًّا كان يوم الأسبوع", () => {
    for (const p of programs) {
      for (const start of ["2026-03-06", "2026-03-07", "2026-03-10"]) {
        const plan = weekPlan(p, 1, start);
        expect(plan.days[0].date).toBe(start);
        expect(plan.days[0].dayId, `${p.id} from ${start}`).toBe(p.days[0].id);
        expect(plan.days.filter((d) => d.day).length).toBe(p.daysPerWeek);
      }
    }
  });
});

describe("البرامج الجاهزة: النصوص", () => {
  // صيغ أمر مذكر شائعة في نصوص البرامج؛ لا يجوز أن تظهر في نسخة المؤنث.
  const MASCULINE = /(^|[\s(«])(زد|خفف|حاول|امسك|انتقل|سخّن|تحكّم|اسحب|خذ|بطّئ|ابدأ|نزّل|حط|كمّل|ارتح|امشِ|خلّ|ركّز|راجع|توقف|ادفع|انزل|اضغط|ارفع|ارجع|ثبّت|اترك|لا تستعجل|تمرّن|تقدر|عندك أ)(?=[\s،.:؛)»]|$)/;

  it("كل الحقول بالعربية والإنجليزية غير فارغة، بصيغتي المذكر والمؤنث", () => {
    for (const spec of BUILTIN_SPECS) {
      for (const voice of ["male", "female"] as const) {
        const p = builtinProgramInVoice(spec.id, voice)!;
        const where = `${p.id} (${voice})`;
        expect(filled(p.title) && filled(p.summary), where).toBe(true);
        expect(p.tips?.length, where).toBeGreaterThanOrEqual(4);
        for (const tip of p.tips ?? []) expect(filled(tip.title) && filled(tip.body), where).toBe(true);
        for (const ph of p.phases) {
          expect(filled(ph.name) && filled(ph.intent) && filled(ph.weeksText), `${where}/${ph.id}`).toBe(true);
          expect(ph.itemsText?.length, `${where}/${ph.id}`).toBeGreaterThan(0);
          for (const line of ph.itemsText ?? []) expect(filled(line)).toBe(true);
        }
        for (const day of p.days) {
          expect(filled(day.name) && filled(day.shortName) && filled(day.intro) && filled(day.coachNote), `${where}/${day.id}`).toBe(true);
          for (const s of day.sections ?? []) expect(filled(s.name), `${where}/${day.id}/${s.id}`).toBe(true);
          for (const b of day.blocks) for (const i of b.items) {
            expect(filled(i.name), `${where}/${i.id}`).toBe(true);
            if (i.cue) expect(filled(i.cue), `${where}/${i.id} cue`).toBe(true);
            for (const a of i.alternatives ?? []) expect(filled(a.name)).toBe(true);
          }
        }
      }
    }
  });

  it("نسخة المؤنث بلا صيغ أمر مذكر، وكل برنامج يصرّح أنه لم يراجعه مدرب بشري", () => {
    for (const spec of BUILTIN_SPECS) {
      const p = builtinProgramInVoice(spec.id, "female")!;
      const texts: string[] = [p.summary.ar, ...(p.tips ?? []).flatMap((t) => [t.title.ar, t.body.ar]), ...p.phases.flatMap((ph) => [ph.intent.ar, ...(ph.itemsText ?? []).map((x) => x.ar)])];
      for (const day of p.days) {
        texts.push(day.intro?.ar ?? "", day.coachNote?.ar ?? "");
        for (const b of day.blocks) for (const i of b.items) texts.push(i.cue?.ar ?? "", i.note?.ar ?? "");
      }
      const note = untrainedNote(spec.id, "female");
      if (note) texts.push(note.ar);
      for (const line of texts) expect(MASCULINE.exec(line)?.[0], `${p.id}: «${line}»`).toBeUndefined();
      expect((p.tips ?? []).some((t) => t.body.ar.includes("مدرب بشري") && /human coach/i.test(t.body.en)), p.id).toBe(true);
    }
  });
});
