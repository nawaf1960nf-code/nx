import { z } from "zod";
import type { Localized, Program } from "@/lib/domain/types";
import type { Adjustment } from "./index";

/**
 * اقتراح المدرب = أساس + تعديلات على عدد المجموعات ومدى التكرارات.
 * يطبَّق على جهاز العميل فقط وبعد قبوله، وينتج برنامجًا جديدًا بمعرّف جديد: برنامج العميل الحالي لا يُمس.
 */

const localized = z.object({ ar: z.string().max(300), en: z.string().max(300) });
const outlineItem = z.object({
  id: z.string().min(1).max(120),
  exerciseId: z.string().min(1).max(120),
  sets: z.number().int().min(0).max(99),
  name: localized.optional(),
  target: z.union([
    z.object({ kind: z.literal("reps"), min: z.number().int().min(0).max(1000), max: z.number().int().min(0).max(1000) }),
    z.object({ kind: z.enum(["time", "distance", "amrap"]) }),
  ]),
});
const outlineSchema = z.object({
  id: z.string().min(1).max(120),
  title: localized,
  days: z
    .array(z.object({ id: z.string().min(1).max(120), name: localized, blocks: z.array(z.object({ items: z.array(outlineItem).max(60) })).max(40) }))
    .max(60),
});

export interface OutlineItem {
  id: string;
  exerciseId: string;
  name: Localized | null;
  sets: number;
  reps: { min: number; max: number } | null;
}
export interface Outline {
  id: string;
  title: Localized;
  days: { id: string; name: Localized; items: OutlineItem[] }[];
}

/** يقرأ من برنامج (قد يكون مدخلًا غير موثوق من جهاز آخر) ما يلزم للعرض والتعديل فقط. null إن لم يكن بالشكل المتوقع. */
export function readOutline(value: unknown): Outline | null {
  const parsed = outlineSchema.safeParse(value);
  if (!parsed.success) return null;
  return {
    id: parsed.data.id,
    title: parsed.data.title,
    days: parsed.data.days.map((d) => ({
      id: d.id,
      name: d.name,
      items: d.blocks.flatMap((b) =>
        b.items.map((it) => ({ id: it.id, exerciseId: it.exerciseId, name: it.name ?? null, sets: it.sets, reps: it.target.kind === "reps" ? { min: it.target.min, max: it.target.max } : null })),
      ),
    })),
  };
}

/** الفرق بين مخطط وأصله: يُرسل ما تغيّر فقط. */
export function diffOutline(base: Outline, edited: Outline): Adjustment[] {
  const out: Adjustment[] = [];
  for (const day of edited.days) {
    const baseDay = base.days.find((d) => d.id === day.id);
    for (const item of day.items) {
      const orig = baseDay?.items.find((i) => i.id === item.id);
      if (!orig) continue;
      const repsChanged = item.reps !== null && orig.reps !== null && (item.reps.min !== orig.reps.min || item.reps.max !== orig.reps.max);
      if (item.sets === orig.sets && !repsChanged) continue;
      out.push({ dayId: day.id, itemId: item.id, sets: item.sets, ...(repsChanged && item.reps ? { repsMin: item.reps.min, repsMax: item.reps.max } : {}) });
    }
  }
  return out;
}

export interface AppliedProposal {
  program: Program;
  applied: number;
  /** تعديلات تشير لتمرين غير موجود في الأساس (أو مدى تكرارات لتمرين بالوقت): تُتخطى وتُعرض، لا تُخمَّن. */
  skipped: Adjustment[];
}

export function proposalProgramId(proposalId: string): string {
  return `coach-${proposalId}`;
}

/** يبني برنامجًا جديدًا من الأساس + التعديلات. الأساس لا يتغير (نسخة عميقة). */
export function applyProposal(base: Program, adjustments: readonly Adjustment[], meta: { proposalId: string; title: string }): AppliedProposal {
  const program = JSON.parse(JSON.stringify(base)) as Program;
  const skipped: Adjustment[] = [];
  let applied = 0;
  for (const adj of adjustments) {
    const item = program.days.find((d) => d.id === adj.dayId)?.blocks.flatMap((b) => b.items).find((i) => i.id === adj.itemId);
    if (!item || (adj.repsMin !== undefined && item.target.kind !== "reps")) {
      skipped.push(adj);
      continue;
    }
    item.sets = adj.sets;
    if (adj.repsMin !== undefined && adj.repsMax !== undefined && item.target.kind === "reps") item.target = { ...item.target, min: adj.repsMin, max: adj.repsMax };
    applied++;
  }
  program.id = proposalProgramId(meta.proposalId);
  program.source = "coach";
  program.title = { ar: meta.title, en: meta.title };
  return { program, applied, skipped };
}

const adjustmentsFromServer = z.array(
  z.object({ dayId: z.string().max(120), itemId: z.string().max(120), sets: z.number().int().min(1).max(20), repsMin: z.number().int().min(1).max(100).optional(), repsMax: z.number().int().min(1).max(100).optional() }),
).max(300);

/** تعديلات وصلت من السيرفر (كتبها المدرب): تُفحص مرة أخرى على جهاز العميل قبل أي استعمال. */
export function parseAdjustments(value: unknown): Adjustment[] | null {
  const parsed = adjustmentsFromServer.safeParse(value);
  if (!parsed.success) return null;
  return parsed.data.every((a) => (a.repsMin === undefined) === (a.repsMax === undefined) && (a.repsMin === undefined || a.repsMin <= (a.repsMax ?? 0))) ? parsed.data : null;
}
