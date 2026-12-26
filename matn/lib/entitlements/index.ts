/**
 * الصلاحيات حسب الخطة (docs/MONETIZATION.md). الآن كل شيء مجاني للجميع، ولا توجد بوابة دفع.
 *
 * الفكرة: الواجهة والسيرفر يسألان `can(feature, ctx)` من الآن، فإذا جاء يوم خطة مدفوعة يتغير هذا الجدول
 * (والجدولان public.plans و public.entitlements) بدون لمس الشاشات.
 * القرار الحقيقي للميزات المدفوعة يُتخذ في السيرفر من جدول entitlements (لا يكتب فيه المستخدم: RLS)،
 * والنسخة في المتصفح للعرض فقط.
 */

export const FEATURES = [
  "workout.log",
  "program.builder",
  "body.metrics",
  "progress.charts",
  "library.offline",
  "sync.cloud",
  "export.data",
  "coach.explain",
  "nutrition.log",
  "support.photo_share",
] as const;

export type Feature = (typeof FEATURES)[number];

export type PlanId = "free" | "plus";

export interface EntitlementContext {
  /** خطة المستخدم السارية؛ بلا حساب أو بلا صف = المجانية. */
  plan?: PlanId | null;
  /** نهاية الصلاحية (ISO) إن وُجدت. منتهية = مجانية. */
  expiresAt?: string | null;
  now?: Date;
}

/** ما تفتحه كل خطة. اليوم المجانية تفتح كل شيء؛ لا ميزة محجوبة. */
const PLAN_FEATURES: Record<PlanId, ReadonlySet<Feature>> = {
  free: new Set(FEATURES),
  plus: new Set(FEATURES),
};

/** ميزات تحتاج حسابًا بطبيعتها (لا علاقة لها بالدفع). */
const NEEDS_ACCOUNT: ReadonlySet<Feature> = new Set<Feature>(["sync.cloud", "support.photo_share"]);

export function effectivePlan(ctx: EntitlementContext = {}): PlanId {
  const plan = ctx.plan ?? "free";
  if (plan === "free") return "free";
  if (ctx.expiresAt) {
    const end = Date.parse(ctx.expiresAt);
    if (!Number.isFinite(end) || end <= (ctx.now ?? new Date()).getTime()) return "free";
  }
  return plan;
}

export function can(feature: Feature, ctx: EntitlementContext & { signedIn?: boolean } = {}): boolean {
  if (NEEDS_ACCOUNT.has(feature) && ctx.signedIn !== true) return false;
  return PLAN_FEATURES[effectivePlan(ctx)].has(feature);
}

/** الإعلانات: لا تظهر لخطة مدفوعة سارية (وهي أصلًا مطفأة للجميع الآن؛ انظر components/ads). */
export function showsAds(ctx: EntitlementContext = {}): boolean {
  return effectivePlan(ctx) === "free";
}
