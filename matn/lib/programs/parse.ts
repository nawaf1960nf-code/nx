/**
 * تحويل نصوص ملف البرنامج (الهدف، الراحة، المدة، الأسابيع، العضلات) إلى قيم مقروءة آليًا.
 * كل دالة ترمي خطأ واضحًا إذا لم تفهم النص؛ لا تخمين.
 */
import { MUSCLES } from "@/lib/domain/types";
import type { MuscleId, ProgramItemKind, ProgramSetUnit, Target, TargetSide } from "@/lib/domain/types";

/** معرّفات العضلات في ملف المالك التي تختلف عن معرّفاتنا. الباقي متطابق. */
export const OWNER_MUSCLE_ID_MAP: Readonly<Record<string, MuscleId>> = {
  fdelt: "front_delts",
  sdelt: "side_delts",
  rdelt: "rear_delts",
  midback: "upper_back",
  lowback: "lower_back",
  hams: "hamstrings",
};

export function mapMuscleId(sourceId: string): MuscleId {
  const mapped = OWNER_MUSCLE_ID_MAP[sourceId] ?? sourceId;
  if (!(MUSCLES as readonly string[]).includes(mapped)) throw new Error(`عضلة غير معروفة: ${sourceId}`);
  return mapped as MuscleId;
}

const SIDE_WORDS: readonly [string, TargetSide][] = [
  ["لكل جهة", "side"],
  ["لكل رجل", "leg"],
  ["لكل يد", "hand"],
];
/** كلمات شدة تأتي بعد الوحدة ولا تغيّر الرقم (تبقى في النص الحرفي). */
const INTENSITY_WORDS = new Set(["قوي", "قوية", "سريع", "سريعة"]);
const APPROX_WORD = "تقريبًا";

/** "6-8" + "تكرار" ← reps 6–8؛ "30-45" + "ثانية لكل جهة" ← time 30–45 لكل جهة؛ "250" + "متر قوي" ← 250 م. */
export function parseTarget(target: string, unitAr: string): Target {
  const m = /^(\d+)(?:-(\d+))?$/.exec(target.trim());
  if (!m) throw new Error(`هدف غير مفهوم: "${target}"`);
  const min = Number(m[1]);
  const max = m[2] === undefined ? min : Number(m[2]);
  if (max < min) throw new Error(`مدى الهدف مقلوب: "${target}"`);

  let unit = unitAr.trim();
  let perSide: TargetSide | undefined;
  for (const [word, side] of SIDE_WORDS) {
    if (unit.endsWith(word)) {
      perSide = side;
      unit = unit.slice(0, -word.length).trim();
      break;
    }
  }
  const words = unit === "" ? [] : unit.split(/\s+/);
  const base = words[0] ?? "";
  let approx = false;
  for (const w of words.slice(1)) {
    if (w === APPROX_WORD) approx = true;
    else if (!INTENSITY_WORDS.has(w)) throw new Error(`وحدة هدف غير مفهومة: "${unitAr}"`);
  }
  const side = perSide ? { perSide } : {};

  if (base === "تكرار" || (base === "" && perSide)) {
    if (approx) throw new Error(`وحدة هدف غير مفهومة: "${unitAr}"`);
    return { kind: "reps", min, max, ...side };
  }
  if (base === "متر") {
    if (approx) throw new Error(`وحدة هدف غير مفهومة: "${unitAr}"`);
    return { kind: "distance", meters: min, ...(max > min ? { maxMeters: max } : {}), ...side };
  }
  const factor = base === "ثانية" || base === "ثواني" ? 1 : base === "دقيقة" || base === "دقائق" ? 60 : 0;
  if (factor === 0) throw new Error(`وحدة هدف غير مفهومة: "${unitAr}"`);
  return {
    kind: "time",
    seconds: min * factor,
    ...(max > min ? { maxSeconds: max * factor } : {}),
    ...side,
    ...(approx ? { approx: true } : {}),
  };
}

export interface ParsedRest {
  /** الحد الأدنى بالثواني (0 إن لم تُذكر راحة). */
  sec: number;
  range?: { min: number; max: number };
}

/** "2-3 د" ← 120–180؛ "60 ث" ← 60؛ null ← بلا راحة. */
export function parseRest(restAr: string | null): ParsedRest {
  if (restAr === null) return { sec: 0 };
  const m = /^(\d+)(?:-(\d+))?\s*(د|ث)$/.exec(restAr.trim());
  if (!m) throw new Error(`راحة غير مفهومة: "${restAr}"`);
  const factor = m[3] === "د" ? 60 : 1;
  const min = Number(m[1]) * factor;
  if (m[2] === undefined) return { sec: min };
  const max = Number(m[2]) * factor;
  if (max < min) throw new Error(`مدى الراحة مقلوب: "${restAr}"`);
  return { sec: min, range: { min, max } };
}

/** "65 إلى 75 دقيقة" ← {65, 75}. */
export function parseDurationMinutes(durationAr: string): { min: number; max: number } {
  const m = /^(\d+)(?:\s+إلى\s+(\d+))?\s+دقيقة$/.exec(durationAr.trim());
  if (!m) throw new Error(`مدة غير مفهومة: "${durationAr}"`);
  const min = Number(m[1]);
  return { min, max: m[2] === undefined ? min : Number(m[2]) };
}

/** "الأسابيع 1 إلى 4" ← {1, 4}؛ "الأسبوع 8" ← {8, 8}. */
export function parseWeeks(weeksAr: string): { weekFrom: number; weekTo: number } {
  const range = /^الأسابيع\s+(\d+)\s+إلى\s+(\d+)$/.exec(weeksAr.trim());
  if (range) return { weekFrom: Number(range[1]), weekTo: Number(range[2]) };
  const single = /^الأسبوع\s+(\d+)$/.exec(weeksAr.trim());
  if (single) return { weekFrom: Number(single[1]), weekTo: Number(single[1]) };
  throw new Error(`أسابيع غير مفهومة: "${weeksAr}"`);
}

const SET_UNITS: Readonly<Record<string, ProgramSetUnit>> = {
  مجموعات: "sets",
  مجموعة: "sets",
  جولات: "rounds",
  جولة: "rounds",
  مرة: "times",
  مرات: "times",
};

export function parseSetUnit(setLabelAr: string): ProgramSetUnit {
  const unit = SET_UNITS[setLabelAr.trim()];
  if (!unit) throw new Error(`تسمية مجموعات غير مفهومة: "${setLabelAr}"`);
  return unit;
}

const KINDS: Readonly<Record<string, ProgramItemKind>> = {
  قوة: "strength",
  تضخيم: "hypertrophy",
  عزل: "isolation",
  "صحة الكتف": "shoulder_health",
  لياقة: "conditioning",
  بطن: "core",
  ثبات: "stability",
  إحماء: "warmup",
  تهدئة: "cooldown",
};

/** نوع غير معروف يصير other والنص الحرفي يبقى في kindLabel. */
export function parseKind(typeAr: string): ProgramItemKind {
  return KINDS[typeAr.trim()] ?? "other";
}
