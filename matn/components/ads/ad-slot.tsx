"use client";

import { usePathname } from "next/navigation";
import type { AdPlacement } from "@/components/shell/ad-slot";
import { showsAds } from "@/lib/entitlements";
import { AD_PROVIDER_CONFIGURED, shouldRenderAd } from "./ad-config";

export type { AdPlacement };

/**
 * موضع إعلان جاهز للمستقبل. لا يرسم شيئًا (ولا يحجز ارتفاعًا ولا يحمّل سكربتًا) ما لم يُهيَّأ مزوّد،
 * ولا يرسم أبدًا في شاشات التمرين أو الحساب (ad-config.ts). اليوم النتيجة دائمًا فراغ.
 */
export function AdSlot({ placement }: { placement: AdPlacement }): null {
  const pathname = usePathname() ?? "/";
  // لا يوجد مكوّن مزوّد يُرسم بعد: حتى لو صار القرار «نعم» لا نعرض صندوقًا فارغًا.
  void shouldRenderAd({ placement, pathname, providerConfigured: AD_PROVIDER_CONFIGURED, planShowsAds: showsAds() });
  return null;
}
