// منطق المكتبة الصافي (بلا تحميل ملفات): بحث، بدائل، ترتيب حسب العضلات.
import type { EquipmentId, MuscleId } from "@/lib/domain/types";
import { normalizeSearchText, searchTokens } from "./normalize";
import type { ExerciseFilters, ExerciseIndexEntry } from "./types";

interface Prepared {
  entry: ExerciseIndexEntry;
  nameAr: string;
  nameEn: string;
  aliases: string[];
  haystack: string;
}

const UNRANKED = 1_000_000;

/** كلمات عضلات دارجة (بعد التوحيد): استعلام من كلمة واحدة منها يضيف تمارين هذه العضلة الأساسية. */
const MUSCLE_WORDS: Record<string, readonly MuscleId[]> = {
  صدر: ["chest"],
  chest: ["chest"],
  ظهر: ["lats", "upper_back"],
  back: ["lats", "upper_back"],
  مجانص: ["lats"],
  كتف: ["front_delts", "side_delts", "rear_delts"],
  اكتاف: ["front_delts", "side_delts", "rear_delts"],
  shoulders: ["front_delts", "side_delts", "rear_delts"],
  بايسبس: ["biceps"],
  biceps: ["biceps"],
  ترايسبس: ["triceps"],
  triceps: ["triceps"],
  ساعد: ["forearms"],
  بطن: ["abs", "obliques"],
  abs: ["abs", "obliques"],
  جوانب: ["obliques"],
  مقعده: ["glutes"],
  ارداف: ["glutes"],
  glutes: ["glutes"],
  اماميه: ["quads"],
  quads: ["quads"],
  خلفيه: ["hamstrings"],
  hamstrings: ["hamstrings"],
  سمانه: ["calves"],
  بطه: ["calves"],
  calves: ["calves"],
  ترابيس: ["traps"],
  ارجل: ["quads", "glutes", "hamstrings"],
  رجل: ["quads", "glutes", "hamstrings"],
  legs: ["quads", "glutes", "hamstrings"],
};
const asArray = <T,>(v: T | readonly T[]): readonly T[] => (Array.isArray(v) ? (v as readonly T[]) : [v as T]);
const popularityOf = (e: ExerciseIndexEntry): number => e.popularity ?? UNRANKED;

function hasAllEquipment(entry: ExerciseIndexEntry, available: readonly EquipmentId[]): boolean {
  return entry.equipment.every((q) => q === "bodyweight" || available.includes(q));
}

export function matchesFilters(entry: ExerciseIndexEntry, f: ExerciseFilters): boolean {
  if (f.muscles?.length) {
    const pool = f.primaryOnly ? entry.primary : [...entry.primary, ...entry.secondary];
    if (!f.muscles.some((m) => pool.includes(m))) return false;
  }
  if (f.equipment?.length && !f.equipment.some((q) => entry.equipment.includes(q))) return false;
  if (f.availableEquipment && !hasAllEquipment(entry, f.availableEquipment)) return false;
  if (f.level && !asArray(f.level).includes(entry.level)) return false;
  if (f.place && !entry.places.includes(f.place)) return false;
  if (f.category && !asArray(f.category).includes(entry.category)) return false;
  if (f.reviewedOnly && !(entry.review.muscles && entry.review.text)) return false;
  return true;
}

/** درجة مطابقة حقل واحد لاستعلام موحَّد: تطابق تام > بداية > كلمات كاملة > جزء. */
function fieldScore(field: string, query: string, tokens: readonly string[]): number {
  if (!field) return 0;
  if (field === query) return 100;
  if (field.startsWith(query + " ")) return 85;
  if (field.startsWith(query)) return 80;
  const words = field.split(" ");
  if (tokens.every((t) => words.includes(t))) return 70;
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 60;
  if (field.includes(query)) return 50;
  if (tokens.every((t) => field.includes(t))) return 40;
  return 0;
}

export interface ExerciseLibrary {
  readonly size: number;
  all(): readonly ExerciseIndexEntry[];
  get(id: string): ExerciseIndexEntry | undefined;
  has(id: string): boolean;
  /** بحث بالاسم العربي أو الإنجليزي أو المرادفات. استعلام فارغ = الكل مرتبًا بالشيوع. */
  search(query: string, filters?: ExerciseFilters): ExerciseIndexEntry[];
  /** بدائل تمرين: المختارة يدويًا أولًا، ثم الأقرب عضليًا؛ تُحترم المعدات المتوفرة إن أُعطيت. */
  alternativesFor(id: string, availableEquipment?: readonly EquipmentId[], limit?: number): ExerciseIndexEntry[];
  /** تمارين لعضلات محددة: الأساسية قبل الثانوية، ثم المركّب، ثم الأشهر. */
  byMuscles(muscles: readonly MuscleId[], filters?: ExerciseFilters): ExerciseIndexEntry[];
}

export function createLibrary(entries: readonly ExerciseIndexEntry[]): ExerciseLibrary {
  const byId = new Map<string, ExerciseIndexEntry>();
  const prepared: Prepared[] = entries.map((entry) => {
    byId.set(entry.id, entry);
    const nameAr = normalizeSearchText(entry.name.ar);
    const nameEn = normalizeSearchText(entry.name.en);
    const aliases = (entry.aliases ?? []).map(normalizeSearchText);
    return { entry, nameAr, nameEn, aliases, haystack: [nameAr, nameEn, ...aliases].join(" | ") };
  });
  const byPopularity = [...entries].sort((a, b) => popularityOf(a) - popularityOf(b) || a.id.localeCompare(b.id));

  const search = (query: string, filters: ExerciseFilters = {}): ExerciseIndexEntry[] => {
    const tokens = searchTokens(query);
    const limit = filters.limit ?? Infinity;
    if (!tokens.length) return byPopularity.filter((e) => matchesFilters(e, filters)).slice(0, limit);
    const q = tokens.join(" ");
    const muscleHits = tokens.length === 1 ? MUSCLE_WORDS[q] : undefined;
    const scored: { entry: ExerciseIndexEntry; score: number }[] = [];
    for (const p of prepared) {
      const textMatch = tokens.every((t) => p.haystack.includes(t));
      const muscleMatch = muscleHits !== undefined && p.entry.primary.some((m) => muscleHits.includes(m));
      if (!textMatch && !muscleMatch) continue;
      if (!matchesFilters(p.entry, filters)) continue;
      const nameScore = Math.max(fieldScore(p.nameAr, q, tokens), fieldScore(p.nameEn, q, tokens));
      const aliasScore = p.aliases.reduce((best, a) => Math.max(best, fieldScore(a, q, tokens)), 0);
      // المرادف يساوي 80% من الاسم، فيبقى «الاسم يبدأ بالاستعلام» فوق «مرادف مطابق».
      const score = Math.max(nameScore, Math.round(aliasScore * 0.8), muscleMatch ? 75 : 0, 30);
      scored.push({ entry: p.entry, score });
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        popularityOf(a.entry) - popularityOf(b.entry) ||
        a.entry.name.en.length - b.entry.name.en.length ||
        a.entry.id.localeCompare(b.entry.id),
    );
    return scored.slice(0, limit).map((s) => s.entry);
  };

  const byMuscles = (muscles: readonly MuscleId[], filters: ExerciseFilters = {}): ExerciseIndexEntry[] => {
    const ranked: { entry: ExerciseIndexEntry; primaryHits: number; secondaryHits: number }[] = [];
    for (const entry of entries) {
      const primaryHits = muscles.filter((m) => entry.primary.includes(m)).length;
      const secondaryHits = muscles.filter((m) => entry.secondary.includes(m)).length;
      if (primaryHits + secondaryHits === 0) continue;
      if (filters.primaryOnly && primaryHits === 0) continue;
      if (!matchesFilters(entry, { ...filters, muscles: undefined })) continue;
      ranked.push({ entry, primaryHits, secondaryHits });
    }
    const compound = (e: ExerciseIndexEntry): number => (e.mechanic === "compound" ? 0 : 1);
    ranked.sort(
      (a, b) =>
        Math.sign(b.primaryHits) - Math.sign(a.primaryHits) ||
        b.primaryHits - a.primaryHits ||
        compound(a.entry) - compound(b.entry) ||
        popularityOf(a.entry) - popularityOf(b.entry) ||
        b.secondaryHits - a.secondaryHits ||
        a.entry.id.localeCompare(b.entry.id),
    );
    return ranked.slice(0, filters.limit ?? Infinity).map((r) => r.entry);
  };

  const alternativesFor = (id: string, availableEquipment?: readonly EquipmentId[], limit = 8): ExerciseIndexEntry[] => {
    const base = byId.get(id);
    if (!base) return [];
    const allowed = (e: ExerciseIndexEntry): boolean => !availableEquipment || hasAllEquipment(e, availableEquipment);
    const out: ExerciseIndexEntry[] = [];
    const seen = new Set<string>([id]);
    const push = (e: ExerciseIndexEntry | undefined): void => {
      if (!e || seen.has(e.id) || !allowed(e)) return;
      seen.add(e.id);
      out.push(e);
    };
    for (const altId of base.alternativeIds ?? []) push(byId.get(altId));
    push(base.easierId ? byId.get(base.easierId) : undefined);
    if (out.length < limit) {
      const similar = byMuscles(base.primary, { category: base.category, primaryOnly: true })
        .filter((e) => e.primary[0] === base.primary[0] || base.primary.every((m) => e.primary.includes(m)))
        .sort((a, b) => Number(b.mechanic === base.mechanic) - Number(a.mechanic === base.mechanic));
      for (const e of similar) {
        if (out.length >= limit) break;
        push(e);
      }
    }
    return out.slice(0, limit);
  };

  return {
    size: entries.length,
    all: () => byPopularity,
    get: (id) => byId.get(id),
    has: (id) => byId.has(id),
    search,
    alternativesFor,
    byMuscles,
  };
}
