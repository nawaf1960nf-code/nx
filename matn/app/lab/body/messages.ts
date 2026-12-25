import { defineMessages } from "@/lib/i18n/core";

/** نصوص صفحة تجربة المجسم (معمل فقط). */
export const bodyLabMessages = defineMessages({
  "title": { ar: "معمل المجسم", en: "Body model lab" },
  "intro": {
    ar: "نموذج تجريبي للمجسم ثلاثي الأبعاد: دوّر، قرّب، واضغط على أي عضلة.",
    en: "Prototype of the 3D figure: rotate, zoom, and tap any muscle.",
  },
  "sex": { ar: "المجسم", en: "Figure" },
  "sex.male": { ar: "رجل", en: "Male" },
  "sex.female": { ar: "امرأة", en: "Female" },
  "demo": { ar: "ماذا يُعرض", en: "What to show" },
  "demo.select": { ar: "اختيار", en: "Select" },
  "demo.exercise": { ar: "تمرين", en: "Exercise" },
  "demo.heat": { ar: "حمل الأسبوع", en: "Week load" },
  "demo.exercise.note": {
    ar: "مثال: ضغط البنش. الأساسية: الصدر. المساعدة: الكتف الأمامي والترايسبس.",
    en: "Example: bench press. Primary: chest. Secondary: front delts and triceps.",
  },
  "demo.heat.note": { ar: "مثال بقيم ثابتة لتجربة التلوين فقط.", en: "Fixed sample values, only to try the coloring." },
  "force2d": { ar: "العرض المبسّط (ثنائي الأبعاد)", en: "Simplified 2D view" },
  "showList": { ar: "إظهار قائمة العضلات", en: "Show the muscle list" },
  "selected": { ar: "المختار", en: "Selected" },
  "selected.none": { ar: "لا شيء بعد. اضغط على عضلة.", en: "Nothing yet. Tap a muscle." },
  "clear": { ar: "مسح الاختيار", en: "Clear selection" },
  "stats": { ar: "قياسات", en: "Measurements" },
  "stats.mode": { ar: "طريقة العرض", en: "Render mode" },
  "stats.reason": { ar: "سبب التبديل", en: "Fallback reason" },
  "stats.triangles": { ar: "المثلثات", en: "Triangles" },
  "stats.drawCalls": { ar: "أوامر الرسم", en: "Draw calls" },
  "stats.load": { ar: "زمن تحميل المجسم", en: "Model load time" },
  "stats.frame": { ar: "زمن الإطار (وسيط)", en: "Frame time (median)" },
  "stats.fps": { ar: "إطار/ث", en: "fps" },
  "stats.ms": { ar: "م.ث", en: "ms" },
  "stats.pending": { ar: "حرّك المجسم ليُقاس", en: "Move the figure to measure" },
});
