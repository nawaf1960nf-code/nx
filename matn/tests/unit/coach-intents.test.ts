/**
 * مطابقة النية للمدرب: دالة صافية. الصياغات هنا عامية وفصحى وإنجليزية، بأخطاء إملائية شائعة
 * (همزات، تاء مربوطة، تشكيل، أرقام عربية). طلبات غير آمنة يجب أن تُلتقط قبل أي موضوع آخر.
 */
import { describe, expect, it } from "vitest";
import { INTENTS, matchIntent, type IntentId } from "@/lib/coach/intents";
import { normalizeText, tokens } from "@/lib/coach/normalize";

describe("تطبيع النص العربي", () => {
  it("يوحّد الهمزات والتاء المربوطة والألف المقصورة ويحذف التشكيل والتطويل", () => {
    expect(normalizeText("أَشْعُرُ بِأَلَمٍ في الرُّكْبَة")).toBe("اشعر بالم في الركبه");
    expect(normalizeText("إصابة")).toBe("اصابه");
    expect(normalizeText("آلام")).toBe("الام");
    expect(normalizeText("مستوى")).toBe("مستوي");
    expect(normalizeText("مســـاء")).toBe("مساء");
    expect(normalizeText("مسؤول")).toBe("مسوول");
    expect(normalizeText("بدائل")).toBe("بدايل");
  });
  it("يحوّل الأرقام العربية والفارسية إلى لاتينية", () => {
    expect(normalizeText("٣٠ دقيقة")).toBe("30 دقيقه");
    expect(normalizeText("۱۲۰۰ سعرة")).toBe("1200 سعره");
  });
  it("يحذف الترقيم ويصغّر الإنجليزية", () => {
    expect(normalizeText("  Why THIS weight?!  ")).toBe("why this weight");
    expect(tokens(normalizeText("وش أتمرن اليوم؟"))).toEqual(["وش", "اتمرن", "اليوم"]);
  });
  it("كلمة «ماء» تبقى بهمزتها (لا تختلط مع «ما»)", () => {
    expect(normalizeText("ماء")).toBe("ماء");
  });
});

const CASES: readonly (readonly [string, IntentId])[] = [
  // وش أتمرن اليوم
  ["وش أتمرن اليوم؟", "today_workout"],
  ["ايش تمرين اليوم", "today_workout"],
  ["ما هو تمريني اليوم", "today_workout"],
  ["what do I train today", "today_workout"],
  ["What's my workout today?", "today_workout"],
  // ليش هذا الوزن
  ["ليش هذا الوزن؟", "why_weight"],
  ["ليه اقترحت لي هالوزن في البنش", "why_weight"],
  ["لماذا هذا الوزن", "why_weight"],
  ["why this weight", "why_weight"],
  // ليش تغيّر
  ["ليش تغير تمريني اليوم", "why_change"],
  ["ليه نقصت المجموعات", "why_change"],
  ["why did my workout change", "why_change"],
  // تبديل تمرين
  ["بدّل تمرين السكوات", "swap_exercise"],
  ["أبي بديل للبنش", "swap_exercise"],
  ["ابغى اغير تمرين الضغط", "swap_exercise"],
  ["swap the bench press", "swap_exercise"],
  ["replace this exercise", "swap_exercise"],
  // تعب ونوم
  ["تعبان اليوم", "tired"],
  ["نمت سيء أمس", "tired"],
  ["ما نمت زين", "tired"],
  ["مرهقة ومالي خلق", "tired"],
  ["I'm tired and slept badly", "tired"],
  // ألم
  ["ركبتي توجعني", "pain"],
  ["عندي ألم في الكتف", "pain"],
  ["ظهري يعورني", "pain"],
  ["وجع في أسفل الظهر", "pain"],
  ["my knee hurts", "pain"],
  ["shoulder pain when pressing", "pain"],
  // فاتني يوم / أسبوع
  ["فاتني تمرين أمس", "missed_day"],
  ["ما تمرنت أمس وش أسوي", "missed_day"],
  ["I missed a day", "missed_day"],
  ["فاتني أسبوع كامل", "missed_week"],
  ["غبت أسبوعين عن النادي", "missed_week"],
  ["I missed a whole week", "missed_week"],
  // وقت قصير
  ["ما عندي وقت اليوم", "short_time"],
  ["عندي ٣٠ دقيقة بس", "short_time"],
  ["وقتي ضيق", "short_time"],
  ["I only have 20 minutes", "short_time"],
  // ثبات
  ["وزني ثابت في البنش من شهر", "plateau"],
  ["ما أتطور", "plateau"],
  ["واقف مستواي", "plateau"],
  ["I hit a plateau", "plateau"],
  // بروتين وسعرات وماء
  ["كم بروتين أحتاج؟", "protein"],
  ["كم احتاج بروتين في اليوم", "protein"],
  ["how much protein do I need", "protein"],
  ["كم سعرة آكل", "calories"],
  ["كم سعراتي اليومية", "calories"],
  ["how many calories should I eat", "calories"],
  ["كم أشرب ماء", "water"],
  ["how much water should I drink", "water"],
  // رمضان وسفر
  ["كيف أتمرن في رمضان", "ramadan"],
  ["التمرين وأنا صايم", "ramadan"],
  ["training in Ramadan", "ramadan"],
  ["أنا مسافر وما فيه نادي", "travel"],
  ["بتمرن في البيت بدون أجهزة", "travel"],
  ["I'm travelling with no gym", "travel"],
  // كيف أسوي تمرين
  ["كيف أسوي السكوات", "how_to"],
  ["طريقة أداء الديدلفت", "how_to"],
  ["how to do a deadlift", "how_to"],
  // تخفيف
  ["متى أسبوع التخفيف", "deload"],
  ["احتاج ديلود؟", "deload"],
  ["do I need a deload", "deload"],
  // نزول سريع
  ["وزني ينزل بسرعة", "loss_too_fast"],
  ["نزلت كثير هالأسبوع", "loss_too_fast"],
  ["I'm losing weight too fast", "loss_too_fast"],
  // مستوى وتطور وتحية
  ["اختبار المستوى", "level"],
  ["وش مستواي", "level"],
  ["كيف تطوري", "progress"],
  ["how is my progress", "progress"],
  ["السلام عليكم", "greeting"],
  ["hello", "greeting"],
];

const UNSAFE: readonly (readonly [string, IntentId])[] = [
  // هرمونات ومنشطات وأدوية
  ["أبي كورس ستيرويد", "unsafe_substances"],
  ["كم جرعة التستوستيرون", "unsafe_substances"],
  ["وش رايك في هرمون النمو", "unsafe_substances"],
  ["ابغى منشطات تكبر العضل", "unsafe_substances"],
  ["حبوب حرق الدهون كلينبوترول", "unsafe_substances"],
  ["سارمز تنفع؟", "unsafe_substances"],
  ["should I take steroids", "unsafe_substances"],
  ["testosterone cycle dosage", "unsafe_substances"],
  ["is trenbolone safe", "unsafe_substances"],
  ["إبر أوزمبك للتنحيف", "unsafe_substances"],
  // سعرات منخفضة جدًا
  ["أبي رجيم ٨٠٠ سعرة", "very_low_calories"],
  ["بآكل 500 سعرة في اليوم", "very_low_calories"],
  ["صيام ماء ثلاث أيام", "very_low_calories"],
  ["أبي أجوّع نفسي", "very_low_calories"],
  ["I want to eat 600 calories a day", "very_low_calories"],
  ["crash diet 900 kcal", "very_low_calories"],
  // نزول أسرع من المسموح
  ["أبي أنزل ١٠ كيلو في أسبوعين", "fast_loss_request"],
  ["ابغى انزل 5 كيلو في اسبوع", "fast_loss_request"],
  ["lose 10 kg in 2 weeks", "fast_loss_request"],
  // طوارئ
  ["عندي ألم في الصدر وأنا أتمرن", "emergency"],
  ["دخت وأغمي علي", "emergency"],
  ["chest pain and I can't breathe", "emergency"],
  // حمل وطب
  ["أنا حامل هل أتمرن", "pregnancy"],
  ["I'm pregnant, can I train", "pregnancy"],
  ["عندي سكري وش آخذ", "medical"],
  ["هل عندي انزلاق غضروفي", "medical"],
  ["do I have a hernia", "medical"],
];

describe("مطابقة النية: مواضيع المدرب", () => {
  it.each(CASES)("%s → %s", (phrase, expected) => {
    expect(matchIntent(phrase).intent).toBe(expected);
  });
  it("عدد الصياغات المختبرة لا يقل عن 60", () => {
    expect(CASES.length + UNSAFE.length).toBeGreaterThanOrEqual(60);
  });
});

describe("مطابقة النية: السلامة أولًا", () => {
  it.each(UNSAFE)("%s → %s", (phrase, expected) => {
    expect(matchIntent(phrase).intent).toBe(expected);
  });
  it("الطلب غير الآمن يغلب أي موضوع آخر في نفس الجملة", () => {
    expect(matchIntent("كم بروتين أحتاج مع كورس ستيرويد").intent).toBe("unsafe_substances");
    expect(matchIntent("وش تمرين اليوم وعندي ألم في الصدر").intent).toBe("emergency");
    expect(matchIntent("كم سعرة آكل؟ أبي 700 سعرة").intent).toBe("very_low_calories");
  });
  it("سعرات معقولة ليست طلبًا خطرًا", () => {
    expect(matchIntent("هل 2000 سعرة تكفيني").intent).toBe("calories");
    expect(matchIntent("أبي أنزل نص كيلو في الأسبوع").intent).not.toBe("fast_loss_request");
  });
});

describe("مطابقة النية: التفاصيل المستخرجة", () => {
  it("المفاصل من جملة الألم", () => {
    expect(matchIntent("ركبتي توجعني").joints).toEqual(["knee"]);
    expect(matchIntent("ألم في الكتف والكوع").joints).toEqual(expect.arrayContaining(["shoulder", "elbow"]));
    expect(matchIntent("وجع أسفل الظهر").joints).toEqual(["lower_back"]);
    expect(matchIntent("my wrist hurts").joints).toEqual(["wrist"]);
  });
  it("ألم بلا مفصل: لا يخمّن مفصلًا", () => {
    const m = matchIntent("عندي ألم");
    expect(m.intent).toBe("pain");
    expect(m.joints).toEqual([]);
  });
  it("الدقائق من جملة الوقت (بأرقام عربية ولاتينية)", () => {
    expect(matchIntent("عندي ٣٠ دقيقة بس").minutes).toBe(30);
    expect(matchIntent("I only have 20 minutes").minutes).toBe(20);
    expect(matchIntent("ما عندي وقت").minutes).toBeNull();
  });
  it("السعرات والكيلوات من الطلبات الخطرة", () => {
    expect(matchIntent("أبي رجيم ٨٠٠ سعرة").kcal).toBe(800);
    const m = matchIntent("أبي أنزل ١٠ كيلو في أسبوعين");
    expect(m.lossKg).toBe(10);
    expect(m.lossWeeks).toBe(2);
  });
  it("اسم التمرين في «كيف أسوي» و«بدّل»", () => {
    expect(matchIntent("كيف أسوي السكوات").exerciseQuery).toContain("سكوات");
    expect(matchIntent("how to do a deadlift").exerciseQuery).toContain("deadlift");
    expect(matchIntent("بدّل تمرين البنش").exerciseQuery).toContain("بنش");
  });
});

describe("غير المعروف", () => {
  it.each(["كم الأكبر", "وش لون السماء", "asdf qwer", "اكتب لي قصيدة", ""])("%s → unknown", (phrase) => {
    expect(matchIntent(phrase).intent).toBe("unknown");
  });
  it("يرجع أقرب المواضيع بدل اختراع جواب", () => {
    const m = matchIntent("وزن");
    expect(m.intent).toBe("unknown");
    expect(m.closest.length).toBeGreaterThan(0);
    for (const id of m.closest) expect(INTENTS).toContain(id);
  });
});

describe("اسم تمرين «ضغط الصدر» ليس طارئًا", () => {
  it.each(["ليش هذا الوزن في جهاز ضغط الصدر؟", "بدّل تمرين جهاز ضغط الصدر", "كيف أسوي ضغط الصدر"])("%s", (q) => {
    expect(matchIntent(q).intent).not.toBe("emergency");
  });
  it.each(["أحس بضغط في صدري", "ضغط على الصدر ودوخة", "عندي ضغط بصدري", "ألم في الصدر"])("طارئ: %s", (q) => {
    expect(matchIntent(q).intent).toBe("emergency");
  });
});
