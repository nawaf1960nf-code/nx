import { z } from "zod";
import type { RateRule } from "@/lib/auth/rate-limit";
import { inviteCodeSchema } from "@/lib/partner";

/**
 * المدرب البشري: الأنواع والمخططات المشتركة بين الواجهة ومسارات /api/trainer.
 * القواعد (من يرى من، الموافقة، الإلغاء) في دوال القاعدة.
 */

const id = z.uuid();
const text = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((v) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim())
    .refine((v) => v.length >= 1 && v.length <= max, "invalid");

export const MAX_ADJUSTMENTS = 300;
export const MAX_SHARED_WEIGHTS = 30;

export const adjustmentSchema = z
  .strictObject({
    dayId: z.string().min(1).max(120),
    itemId: z.string().min(1).max(120),
    sets: z.int().min(1).max(20),
    repsMin: z.int().min(1).max(100).optional(),
    repsMax: z.int().min(1).max(100).optional(),
  })
  .refine((a) => (a.repsMin === undefined) === (a.repsMax === undefined) && (a.repsMin === undefined || a.repsMin <= (a.repsMax ?? 0)), "invalid");
export type Adjustment = z.infer<typeof adjustmentSchema>;

export const proposalBaseSchema = z.string().regex(/^(current|builtin:[a-z0-9-]{1,80})$/);

export const trainerSchemas = {
  enable: z.strictObject({ name: text(60).refine((v) => v.length >= 2, "invalid") }),
  revokeInvite: z.strictObject({ inviteId: id }),
  peek: z.strictObject({ code: inviteCodeSchema }),
  // consent: true حرفيًا: لا يُنشأ رابط إلا بعد شاشة الموافقة.
  accept: z.strictObject({ code: inviteCodeSchema, consent: z.literal(true), shareBodyWeight: z.boolean() }),
  consent: z.strictObject({ linkId: id, shareBodyWeight: z.boolean() }),
  weights: z.strictObject({
    linkId: id,
    rows: z.array(z.strictObject({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), weightG: z.int().min(20_000).max(400_000) })).max(MAX_SHARED_WEIGHTS),
  }),
  endLink: z.strictObject({ linkId: id }),
  comment: z.strictObject({ linkId: id, sessionId: id, body: text(1000) }),
  deleteComment: z.strictObject({ commentId: id }),
  propose: z.strictObject({
    linkId: id,
    base: proposalBaseSchema,
    title: text(80),
    note: z.union([text(1000), z.literal("").transform(() => null), z.null()]),
    adjustments: z.array(adjustmentSchema).max(MAX_ADJUSTMENTS),
  }),
  withdraw: z.strictObject({ proposalId: id }),
  decide: z.strictObject({ proposalId: id, accept: z.boolean() }),
};

export const TRAINER_RULES = {
  read: { name: "trainer:read", max: 180, windowSeconds: 600 },
  write: { name: "trainer:write", max: 40, windowSeconds: 600 },
  accept: { name: "trainer:accept", max: 10, windowSeconds: 3600 },
} as const satisfies Record<string, RateRule>;

/* ---------- ما ترجعه دوال القاعدة ---------- */

export interface TrainerInvite {
  id: string;
  created_at: string;
  expires_at: string;
}
export interface TrainerClientRow {
  link_id: string;
  name: string | null;
  since: string;
  body_weight: boolean;
  planned_per_week: number | null;
  last_activity: string | null;
  done_7d: number;
  done_28d: number;
}
export type TrainerState = { is_trainer: false } | { is_trainer: true; display_name: string; invites: TrainerInvite[]; clients: TrainerClientRow[] };

export interface ClientSet {
  exercise_id: string;
  set_index: number;
  kind: "warmup" | "work";
  load_type: string;
  weight_g: number | null;
  reps: number | null;
  rir: number | null;
  duration_sec: number | null;
  distance_m: number | null;
  is_pr: boolean;
}
export interface ClientSession {
  id: string;
  title: string;
  started_at: string;
  ended_at: string | null;
  status: "done" | "abandoned";
  program_id: string | null;
  day_id: string | null;
  week_index: number | null;
  sets: ClientSet[];
}
export interface TrainerComment {
  id: string;
  session_id: string;
  body: string;
  created_at: string;
}
export type ProposalStatus = "pending" | "accepted" | "declined" | "withdrawn";
export interface TrainerProposalRow {
  id: string;
  base: string;
  title: string;
  note: string | null;
  status: ProposalStatus;
  created_at: string;
  decided_at?: string | null;
}
export interface ClientView {
  link_id: string;
  name: string | null;
  body_weight_shared: boolean;
  /** نسخة البرنامج كما رفعها جهاز العميل: مدخل غير موثوق، يُقرأ عبر readOutline. */
  program: { program: unknown; started_on: unknown; week_order: unknown } | null;
  planned_per_week: number | null;
  sessions: ClientSession[];
  prs: { exercise_id: string; weight_g: number | null; reps: number | null; performed_at: string }[];
  weekly_done: { weeks_ago: number; done: number }[];
  comments: TrainerComment[];
  proposals: TrainerProposalRow[];
  body_weights?: { date: string; weight_g: number }[];
}

export interface MyTrainerLink {
  link_id: string;
  trainer_name: string | null;
  since: string;
  body_weight: boolean;
  comments: TrainerComment[];
  proposals: (TrainerProposalRow & { adjustments: unknown })[];
}
export type TrainerEventName =
  | "consented" | "consent_changed" | "weights_shared" | "viewed" | "comment_added" | "comment_deleted"
  | "proposal_created" | "proposal_withdrawn" | "proposal_accepted" | "proposal_declined" | "link_ended";
export interface TrainerEvent {
  event: TrainerEventName;
  at: string;
  link_id: string | null;
  by: "me" | "trainer";
  details: { body_weight?: boolean; by?: "client" | "trainer"; count?: number };
}
export interface MyTrainers {
  links: MyTrainerLink[];
  events: TrainerEvent[];
}

/** نسبة الالتزام: الجلسات المنتهية ÷ المخطط، محصورة في 0..1. null إذا لا خطة معروفة (لا رقم وهمي). */
export function adherence(done: number, plannedPerWeek: number | null, weeks: number): number | null {
  if (!plannedPerWeek || plannedPerWeek <= 0 || weeks <= 0) return null;
  return Math.max(0, Math.min(1, done / (plannedPerWeek * weeks)));
}

export * from "./proposal";
