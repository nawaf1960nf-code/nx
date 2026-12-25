import { useMemo } from "react";
import { defineMessages, g, translate, type Vars } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";

/**
 * نصوص المجسم بالصيغ الثلاث. محلية هنا لأن قاموس lib/i18n/messages يملكه فريق الواجهة؛
 * الشكل مطابق له (defineMessages) فيمكن نقلها إليه كما هي.
 */
export const bodyMessages = defineMessages({
  "body.view.label": { ar: "جهة العرض", en: "View side" },
  "body.view.front": { ar: "أمام", en: "Front" },
  "body.view.back": { ar: "خلف", en: "Back" },
  "body.loading": { ar: "يحمّل المجسم…", en: "Loading the model…" },
  "body.canvas.label": {
    ar: g(
      "مجسم العضلات ثلاثي الأبعاد. اسحب للتدوير، وقرّب بإصبعين، واضغط على عضلة لاختيارها. القائمة التالية تؤدي نفس الغرض.",
      "مجسم العضلات ثلاثي الأبعاد. اسحبي للتدوير، وقرّبي بإصبعين، واضغطي على عضلة لاختيارها. القائمة التالية تؤدي نفس الغرض.",
    ),
    en: "3D muscle figure. Drag to rotate, pinch to zoom, tap a muscle to select it. The list that follows does the same.",
  },
  "body.canvas.labelStatic": { ar: "مجسم العضلات ثلاثي الأبعاد.", en: "3D muscle figure." },
  "body.flat.label": { ar: "رسم العضلات: {side}", en: "Muscle drawing: {side}" },
  "body.list.label": { ar: "قائمة العضلات", en: "Muscle list" },
  "body.list.primary": { ar: "أساسية", en: "primary" },
  "body.list.secondary": { ar: "مساعدة", en: "secondary" },
  "body.fallback.note": {
    ar: "عرض مبسّط ثنائي الأبعاد: جهازك أو متصفحك لا يشغّل المجسم ثلاثي الأبعاد بسلاسة.",
    en: "Simplified 2D view: this device or browser cannot run the 3D figure smoothly.",
  },
});

export type BodyMessageKey = keyof typeof bodyMessages;

export function useBodyT(): { t: (key: BodyMessageKey, vars?: Vars) => string; locale: "ar" | "en" } {
  const { voice, locale } = useT();
  return useMemo(() => ({ t: (key, vars) => translate(bodyMessages, voice, key, vars), locale }), [voice, locale]);
}
