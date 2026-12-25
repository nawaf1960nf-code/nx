import { defineMessages, g } from "../core";

/**
 * نصوص المجسم وأسماء العضلات وملف التعريف (manifest). كانت داخل components/body و app/manifest.ts
 * ونُقلت هنا حتى يمر كل نص للمستخدم من lib/i18n.
 * أسماء chest و front_delts و side_delts و triceps موجودة في common.ts.
 */
export const body = defineMessages({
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
  "body.attribution.changes": {
    ar: "عُدّل عن الأصل: دُمجت الأجزاء في مجموعات عضلية، بُسّطت الشبكات، حُذفت الأسطح المخفية، واشتُقت نسخة أنثوية بتعديل النِّسب.",
    en: "Modified from the original: parts merged into muscle groups, meshes simplified, hidden surfaces removed, and a female variant derived by changing proportions.",
  },

  "muscle.rear_delts": { ar: "الكتف الخلفي", en: "Rear delts" },
  "muscle.biceps": { ar: "البايسبس", en: "Biceps" },
  "muscle.forearms": { ar: "الساعد", en: "Forearms" },
  "muscle.lats": { ar: "الظهر العريض (المجانص)", en: "Lats" },
  "muscle.upper_back": { ar: "وسط الظهر", en: "Mid back" },
  "muscle.traps": { ar: "الترابيس", en: "Traps" },
  "muscle.lower_back": { ar: "أسفل الظهر", en: "Lower back" },
  "muscle.abs": { ar: "البطن", en: "Abs" },
  "muscle.obliques": { ar: "الخواصر", en: "Obliques" },
  "muscle.glutes": { ar: "المؤخرة", en: "Glutes" },
  "muscle.quads": { ar: "الفخذ الأمامي", en: "Quads" },
  "muscle.hamstrings": { ar: "الفخذ الخلفي", en: "Hamstrings" },
  "muscle.adductors": { ar: "الفخذ الداخلي", en: "Adductors" },
  "muscle.abductors": { ar: "جانب الورك", en: "Hip abductors" },
  "muscle.calves": { ar: "السمانة", en: "Calves" },
  "muscle.hip_flexors": { ar: "مثنيات الورك", en: "Hip flexors" },
  "muscle.neck": { ar: "الرقبة", en: "Neck" },

  /* فاصل القوائم داخل الجملة: «الصدر، الظهر» / "Chest, Back". */
  "list.separator": { ar: "، ", en: ", " },

  "adhoc.dayName": { ar: "تمرين: {muscles}", en: "Workout: {muscles}" },
  "adhoc.summary": { ar: "تمرين من اختيار العضلات في شاشة الجسم.", en: "A workout built from muscles picked on the Body screen." },

  "manifest.name": { ar: "مَتن — مدربك في النادي", en: "Matn — your coach at the gym" },
  "manifest.description": { ar: "مدرب شخصي للنادي: برنامجك، تسجيل أوزانك، وتطورك.", en: "A personal gym coach: your program, your logged weights and your progress." },
});
