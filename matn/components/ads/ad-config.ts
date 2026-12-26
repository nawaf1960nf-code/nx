import type { AdPlacement } from "@/components/shell/ad-slot";

/**
 * قرار ظهور الإعلان (منطق صافٍ ليُختبر). لا يظهر شيء إلا إذا اجتمع كل هذا:
 * مزوّد إعلانات مهيأ في البناء + الموضع من القائمة المسموحة + المسار ليس محظورًا + الخطة تسمح.
 * اليوم لا يوجد مزوّد مهيأ (ولا متغير بيئة له)، فالنتيجة دائمًا «لا».
 */

/** مسارات لا يظهر فيها إعلان أبدًا، مهما كانت الإعدادات. */
export const AD_FORBIDDEN_PREFIXES = ["/workout", "/onboarding", "/login", "/signup", "/reset", "/confirm", "/account", "/admin", "/privacy", "/auth"] as const;

export const AD_ALLOWED_PLACEMENTS: readonly AdPlacement[] = ["library-end", "progress-end", "weekly-report-end"];

export interface AdDecisionInput {
  placement: string;
  pathname: string;
  /** هل يوجد مزوّد إعلانات مهيأ؟ */
  providerConfigured: boolean;
  /** هل خطة المستخدم تعرض إعلانات؟ (lib/entitlements.showsAds) */
  planShowsAds: boolean;
}

export function isAdForbiddenPath(pathname: string): boolean {
  return AD_FORBIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function shouldRenderAd(input: AdDecisionInput): boolean {
  if (!input.providerConfigured || !input.planShowsAds) return false;
  if (!(AD_ALLOWED_PLACEMENTS as readonly string[]).includes(input.placement)) return false;
  return !isAdForbiddenPath(input.pathname);
}

/** لا مزوّد إعلانات في هذه النسخة. تفعيله يحتاج قرار المالك + تحديث سياسة الخصوصية و CSP (انظر docs/MONETIZATION.md). */
export const AD_PROVIDER_CONFIGURED = false;
