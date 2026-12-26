import { z } from "zod";
import type { RateRule } from "@/lib/auth/rate-limit";

/**
 * شريك التمرين: الأنواع والمخططات المشتركة بين الواجهة ومسارات /api/partner.
 * كل القواعد الحقيقية (من يرى ماذا، صلاحية الرمز، الإنهاء) في دوال القاعدة؛ هنا التحقق من شكل المدخلات فقط.
 */

/** أبجدية الرمز: بلا I و O و 0 و 1 (تلتبس عند الكتابة). نفسها في private.new_invite_code. */
export const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 12;
export const INVITE_TTL_HOURS = 24;
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/;

/** يوحّد ما يكتبه المستخدم: حروف كبيرة، بلا مسافات ولا شرطات. لا يصحّح الحروف (لا تخمين). */
export function normalizeInviteCode(raw: string): string {
  return raw.normalize("NFKC").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function isInviteCode(code: string): boolean {
  return CODE_RE.test(code);
}

/** للعرض: XXXX-XXXX-XXXX. */
export function formatInviteCode(code: string): string {
  return normalizeInviteCode(code).replace(/(.{4})(?=.)/g, "$1-");
}

/** الرمز في جزء # من الرابط: لا يصل للسيرفر ولا لسجلاته ولا لترويسة Referer. */
export function inviteLink(origin: string, path: "/partner" | "/trainer/mine", code: string): string {
  return `${origin}${path}#code=${normalizeInviteCode(code)}`;
}

export function codeFromHash(hash: string): string | null {
  const m = /^#code=([A-Za-z0-9-]{1,40})$/.exec(hash);
  if (!m) return null;
  const code = normalizeInviteCode(m[1]);
  return isInviteCode(code) ? code : null;
}

export type InviteState = "open" | "used" | "revoked" | "expired";

/** حالة دعوة في لحظة معيّنة. الترتيب: المستعملة والملغاة نهائيتان، ثم الانتهاء بالوقت. */
export function inviteState(invite: { expiresAt: string; usedAt?: string | null; revokedAt?: string | null }, nowMs: number): InviteState {
  if (invite.usedAt) return "used";
  if (invite.revokedAt) return "revoked";
  const expires = Date.parse(invite.expiresAt);
  return Number.isFinite(expires) && expires > nowMs ? "open" : "expired";
}

/** الساعات المتبقية (مقرّبة للأعلى) لدعوة مفتوحة، أو 0. */
export function hoursLeft(expiresAt: string, nowMs: number): number {
  const ms = Date.parse(expiresAt) - nowMs;
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 3_600_000) : 0;
}

export const SHARE_KEYS = ["today", "streak", "summary", "prs"] as const;
export type ShareKey = (typeof SHARE_KEYS)[number];
export type ShareFlags = Record<ShareKey, boolean>;
export const NO_SHARES: ShareFlags = { today: false, streak: false, summary: false, prs: false };

export const inviteCodeSchema = z
  .string()
  .max(40)
  .transform((v) => normalizeInviteCode(v))
  .refine((v) => isInviteCode(v), "invalid");

export const sharesSchema = z.strictObject({ today: z.boolean(), streak: z.boolean(), summary: z.boolean(), prs: z.boolean() });
const id = z.uuid();

export const partnerSchemas = {
  createInvite: z.strictObject({ shares: sharesSchema }),
  revokeInvite: z.strictObject({ inviteId: id }),
  peek: z.strictObject({ code: inviteCodeSchema }),
  accept: z.strictObject({ code: inviteCodeSchema, shares: sharesSchema }),
  setShares: z.strictObject({ linkId: id, shares: sharesSchema }),
  endLink: z.strictObject({ linkId: id }),
};

export const PARTNER_RULES = {
  read: { name: "partner:read", max: 120, windowSeconds: 600 },
  write: { name: "partner:write", max: 30, windowSeconds: 600 },
  // إدخال الرموز: حد ضيق (والقاعدة تفرض حدها أيضًا).
  accept: { name: "partner:accept", max: 10, windowSeconds: 3600 },
} as const satisfies Record<string, RateRule>;

/** إزاحة التوقيت المحلي بالدقائق شرق UTC، محصورة كما تحصرها القاعدة. */
export function clampOffset(value: unknown): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : typeof value === "number" ? value : 0;
  return Number.isFinite(n) ? Math.max(-720, Math.min(840, Math.trunc(n))) : 0;
}

/* ---------- ما ترجعه partner_overview ---------- */

export interface PartnerSummary {
  title: string;
  started_at: string;
  duration_min: number | null;
  exercises: number;
  sets: number;
}
export interface PartnerPr {
  exercise_id: string;
  weight_g: number;
  reps: number | null;
  performed_at: string;
}
/** الحقول غير المشارَكة غير موجودة في الرد أصلًا. */
export interface PartnerShared {
  shares?: ShareFlags;
  today_done?: boolean;
  streak?: number;
  summary?: PartnerSummary | null;
  prs?: PartnerPr[];
}
export interface PartnerLink {
  id: string;
  since: string;
  partner_name: string | null;
  mine: ShareFlags;
  theirs: PartnerShared;
  /** حساب الشريك معطَّل الآن: لا يُقرأ عنه شيء ما دام معطَّلًا (P8-06). */
  suspended?: boolean;
}
/** ما ترجعه partner_peek_invite قبل القبول. */
export interface PartnerInvitePeek {
  status?: string;
  inviter_name?: string | null;
  shares?: ShareFlags;
}
export interface PartnerInvite {
  id: string;
  created_at: string;
  expires_at: string;
  shares: ShareFlags;
}
export type PartnerEventName = "invite_created" | "invite_revoked" | "link_started" | "shares_changed" | "viewed" | "link_ended";
export interface PartnerEvent {
  event: PartnerEventName;
  at: string;
  link_id: string | null;
  details: { shares?: ShareFlags; by_me?: boolean };
}
export interface PartnerOverview {
  invites: PartnerInvite[];
  links: PartnerLink[];
  events: PartnerEvent[];
}
