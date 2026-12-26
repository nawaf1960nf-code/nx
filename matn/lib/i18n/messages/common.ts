import { defineMessages, g } from "../core";

/** نصوص مشتركة: الاسم، التنقل، عناصر الواجهة، حالة الحفظ، الوحدات. */
export const common = defineMessages({
  "app.name": { ar: "مَتن", en: "Matn" },
  "app.tagline": { ar: "مدربك في النادي", en: "Your coach at the gym" },
  "app.description": {
    ar: "مدرب شخصي للنادي: برنامجك، أوزانك، وتطورك في مكان واحد.",
    en: "A personal gym coach: your program, your weights and your progress in one place.",
  },
  "a11y.skipToContent": { ar: "انتقال إلى المحتوى", en: "Skip to content" },
  "a11y.mainNav": { ar: "التنقل الرئيسي", en: "Main navigation" },
  "a11y.loading": { ar: "جارٍ التحميل…", en: "Loading…" },
  "a11y.notifications": { ar: "التنبيهات", en: "Notifications" },

  "nav.today": { ar: "اليوم", en: "Today" },
  "nav.exercises": { ar: "التمارين", en: "Exercises" },
  "nav.progress": { ar: "التطور", en: "Progress" },
  "nav.coach": { ar: "المدرب", en: "Coach" },
  "nav.me": { ar: "حسابي", en: "Me" },

  "action.close": { ar: "إغلاق", en: "Close" },
  "action.cancel": { ar: "إلغاء", en: "Cancel" },
  "action.save": { ar: g("احفظ", "احفظي"), en: "Save" },
  "action.saving": { ar: "جارٍ الحفظ…", en: "Saving…" },
  "action.delete": { ar: g("احذف", "احذفي"), en: "Delete" },
  "action.retry": { ar: g("حاول مرة ثانية", "حاولي مرة ثانية"), en: "Try again" },
  "action.undo": { ar: "تراجع", en: "Undo" },
  "action.dismiss": { ar: "إخفاء التنبيه", en: "Dismiss notification" },
  "action.show": { ar: "إظهار", en: "Show" },
  "action.hide": { ar: "إخفاء", en: "Hide" },

  "stepper.increase": { ar: "زيادة {label}", en: "Increase {label}" },
  "stepper.decrease": { ar: "تنقيص {label}", en: "Decrease {label}" },

  "theme.label": { ar: "المظهر", en: "Appearance" },
  "theme.system": { ar: "تلقائي", en: "Auto" },
  "theme.light": { ar: "فاتح", en: "Light" },
  "theme.dark": { ar: "داكن", en: "Dark" },

  "voice.label": { ar: "صيغة الخطاب", en: "Language and voice" },
  "voice.ar-m": { ar: "عربي (مذكر)", en: "Arabic (masculine)" },
  "voice.ar-f": { ar: "عربي (مؤنث)", en: "Arabic (feminine)" },
  "voice.en": { ar: "English", en: "English" },

  /* حالة الحفظ: ثلاث حالات فقط يراها المستخدم. */
  "sync.local": { ar: "محفوظ على الجوال", en: "Saved on this phone" },
  "sync.synced": { ar: "محفوظ في حسابك", en: "Saved to your account" },
  "sync.problem": { ar: "فيه مشكلة", en: "Needs attention" },
  "sync.local.hint": {
    ar: "بياناتك محفوظة على هذا الجهاز، وتنرفع لحسابك أول ما يرجع الاتصال.",
    en: "Your data is saved on this device and uploads to your account when you are back online.",
  },
  "sync.synced.hint": {
    ar: "كل شي محفوظ في حسابك وتقدر تفتحه من أي جهاز.",
    en: "Everything is saved to your account and available on any device.",
  },
  "sync.problem.hint": {
    ar: g(
      "ما قدرنا نرفع آخر تعديل. بياناتك ما زالت محفوظة على الجوال. اضغط لمعرفة التفاصيل.",
      "ما قدرنا نرفع آخر تعديل. بياناتك ما زالت محفوظة على الجوال. اضغطي لمعرفة التفاصيل.",
    ),
    en: "The last change could not be uploaded. Your data is still saved on this phone. Tap for details.",
  },

  "unit.kg": { ar: "كجم", en: "kg" },
  "unit.lb": { ar: "رطل", en: "lb" },
  "unit.min.short": { ar: "د", en: "min" },
  "unit.sec.short": { ar: "ث", en: "s" },

  /* معدودات: الفئات حسب قواعد الجمع العربية. */
  "count.minutes.one": { ar: "دقيقة واحدة", en: "{n} minute" },
  "count.minutes.two": { ar: "دقيقتان", en: "{n} minutes" },
  "count.minutes.few": { ar: "{n} دقائق", en: "{n} minutes" },
  "count.minutes.other": { ar: "{n} دقيقة", en: "{n} minutes" },
  "count.exercises.one": { ar: "تمرين واحد", en: "{n} exercise" },
  "count.exercises.two": { ar: "تمرينان", en: "{n} exercises" },
  "count.exercises.few": { ar: "{n} تمارين", en: "{n} exercises" },
  "count.exercises.other": { ar: "{n} تمرين", en: "{n} exercises" },
  "count.sets.one": { ar: "مجموعة واحدة", en: "{n} set" },
  "count.sets.two": { ar: "مجموعتان", en: "{n} sets" },
  "count.sets.few": { ar: "{n} مجموعات", en: "{n} sets" },
  "count.sets.other": { ar: "{n} مجموعة", en: "{n} sets" },

  "muscle.chest": { ar: "الصدر", en: "Chest" },
  "muscle.front_delts": { ar: "الكتف الأمامي", en: "Front delts" },
  "muscle.side_delts": { ar: "الكتف الجانبي", en: "Side delts" },
  "muscle.triceps": { ar: "الترايسبس", en: "Triceps" },

  "home.lab.title": { ar: "معمل التصميم", en: "Design lab" },
  "home.lab.body": {
    ar: "صفحات مراجعة نظام التصميم واتجاهات شاشة اليوم. محتواها للعرض فقط.",
    en: "Review pages for the design system and the Today screen directions. Their content is for display only.",
  },
});
