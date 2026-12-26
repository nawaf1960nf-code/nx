/**
 * ترجمة إنجليزية للعناوين القصيرة في برنامج المالك (الملف عربي فقط).
 * النص العربي يبقى حرفيًا من الملف؛ هذه للواجهة الإنجليزية فقط. الملاحظات الحرة تبقى بلا ترجمة.
 */
export const OWNER_LABELS_EN: Readonly<Record<string, string>> = {
  // عناوين الأيام
  "علوي (أ): قوة الصدر والظهر + حمل": "Upper A: chest and back strength + carry",
  "سفلي (أ): الفخذ الأمامي + تزلج": "Lower A: quads + SkiErg",
  "هوائي: جري وتحمّل + بطن": "Aerobic: run and endurance + abs",
  "لياقة وظيفية (يوم الهجين)": "Functional fitness (hybrid day)",
  "علوي (ب): عرض الظهر والأكتاف + دراجة": "Upper B: back width and shoulders + bike",
  "سفلي (ب): الخلفية والمقعدة + مشي بميلان": "Lower B: hamstrings and glutes + incline walk",
  "علوي (أ)": "Upper A",
  "سفلي (أ)": "Lower A",
  هوائي: "Aerobic",
  "لياقة وظيفية": "Functional fitness",
  "علوي (ب)": "Upper B",
  "سفلي (ب)": "Lower B",
  // المجموعات داخل اليوم
  الأرجل: "Legs",
  الأكتاف: "Shoulders",
  "الأكتاف والذراع": "Shoulders and arms",
  الإحماء: "Warm-up",
  البطن: "Abs",
  التهدئة: "Cool-down",
  الجذع: "Core",
  الدائرة: "Circuit",
  الذراع: "Arms",
  "الصدر والظهر": "Chest and back",
  "الكتف والبطن": "Shoulders and abs",
  "اللياقة: تزلج": "Conditioning: SkiErg",
  "اللياقة: حمل ومشي": "Conditioning: carry and walk",
  "اللياقة: دراجة": "Conditioning: bike",
  "اللياقة: قاعدة هوائية": "Conditioning: aerobic base",
  "الهوائي (حسب أسبوعك)": "Aerobic (by your week)",
  // أنواع التمارين
  قوة: "Strength",
  تضخيم: "Hypertrophy",
  عزل: "Isolation",
  "صحة الكتف": "Shoulder health",
  لياقة: "Conditioning",
  بطن: "Abs",
  ثبات: "Stability",
  إحماء: "Warm-up",
  تهدئة: "Cool-down",
  // المراحل
  التأسيس: "Foundation",
  التصعيد: "Build-up",
  تخفيف: "Deload",
  التنشيف: "Cut",
  التحديد: "Definition",
  تقييم: "Assessment",
  // العضلات
  الصدر: "Chest",
  "الكتف الأمامي": "Front delts",
  "الكتف الجانبي": "Side delts",
  "الكتف الخلفي": "Rear delts",
  الترابيس: "Traps",
  البايسبس: "Biceps",
  الترايسبس: "Triceps",
  "الساعد والقبضة": "Forearms and grip",
  الجوانب: "Obliques",
  "العضلة العريضة (المجنص)": "Lats",
  "منتصف الظهر": "Mid back",
  "أسفل الظهر": "Lower back",
  "عضلات المقعدة": "Glutes",
  "الفخذ الأمامي": "Quads",
  الخلفية: "Hamstrings",
  "الفخذ الداخلي": "Adductors",
  السمانة: "Calves",
};

/** عنوان قصير: عربي حرفي + ترجمته إن وُجدت. */
export function label(ar: string): { ar: string; en: string } {
  return { ar, en: OWNER_LABELS_EN[ar] ?? "" };
}

/** نص حر: عربي حرفي بلا ترجمة. */
export function freeText(ar: string): { ar: string; en: string } {
  return { ar, en: "" };
}
