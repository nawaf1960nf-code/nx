import { defineMessages, g } from "../core";

/** نصوص صفحة الحساب وقسم الحساب في الإعدادات. */
export const account = defineMessages({
  "account.title": { ar: "الحساب", en: "Account" },
  "account.loading": { ar: "يتحقق من حسابك…", en: "Checking your account…" },
  "account.loadFailed": { ar: g("ما قدرنا نقرأ حسابك من السيرفر. تأكد من النت وأعد المحاولة.", "ما قدرنا نقرأ حسابك من السيرفر. تأكدي من النت وأعيدي المحاولة."), en: "We could not read your account from the server. Check your connection and retry." },
  "account.retry": { ar: g("أعد المحاولة", "أعيدي المحاولة"), en: "Retry" },
  "account.signedInAs": { ar: "داخل بـ {email}", en: "Signed in as {email}" },

  "account.settings.title": { ar: "الحساب", en: "Account" },
  "account.settings.guest": {
    ar: g("أنت الآن ضيف: بياناتك على هذا الجهاز فقط. الحساب يحفظ نسخة خارجه.", "أنتِ الآن ضيفة: بياناتك على هذا الجهاز فقط. الحساب يحفظ نسخة خارجه."),
    en: "You are a guest: your data lives on this device only. An account keeps a copy elsewhere.",
  },
  "account.settings.notConfigured": { ar: "الحسابات غير مفعّلة في هذه النسخة؛ بياناتك تبقى على هذا الجهاز.", en: "Accounts are not enabled on this deployment; your data stays on this device." },
  "account.settings.open": { ar: g("افتح صفحة الحساب", "افتحي صفحة الحساب"), en: "Open account page" },
  "account.settings.login": { ar: g("ادخل", "ادخلي"), en: "Sign in" },
  "account.settings.signup": { ar: g("أنشئ حسابًا", "أنشئي حسابًا"), en: "Create account" },
  "account.settings.privacy": { ar: "سياسة الخصوصية", en: "Privacy policy" },

  "account.moved": { ar: "انتقل {n} سجل من هذا الجهاز لحسابك، ويُرفع الآن.", en: "{n} records moved from this device to your account and are uploading now." },
  "account.welcome": { ar: "تم الدخول. بياناتك تتزامن مع حسابك.", en: "Signed in. Your data is syncing with your account." },

  "account.profile.title": { ar: "بياناتي", en: "My details" },
  "account.profile.incomplete": { ar: g("أكمل بياناتك: رقم الجوال أو تاريخ الميلاد ناقص.", "أكملي بياناتك: رقم الجوال أو تاريخ الميلاد ناقص."), en: "Complete your details: mobile number or date of birth is missing." },
  "account.profile.email.hint": { ar: "الإيميل لا يتغير من هنا.", en: "The email cannot be changed here." },
  "account.profile.save": { ar: g("احفظ", "احفظي"), en: "Save" },
  "account.profile.saved": { ar: "انحفظت بياناتك.", en: "Your details are saved." },

  "account.plan.title": { ar: "الخطة", en: "Plan" },
  "account.plan.free": { ar: "المجانية: كل الميزات مفتوحة الآن، ولا يوجد دفع في الموقع.", en: "Free: every feature is open now, and there is no payment on the site." },

  "account.export.title": { ar: "نسخة من بياناتي", en: "A copy of my data" },
  "account.export.body": { ar: "ملف واحد فيه كل ما على هذا الجهاز وكل ما يحفظه السيرفر عنك: الملف الشخصي، التمارين، القياسات، وسجل مشاركة الصور.", en: "One file with everything on this device and everything the server stores about you: profile, training, measurements and the photo-sharing log." },
  "account.export.action": { ar: g("نزّل بياناتي (JSON)", "نزّلي بياناتي (JSON)"), en: "Download my data (JSON)" },
  "account.export.done": { ar: "نزل الملف.", en: "The file was downloaded." },
  "account.export.partial": { ar: "نزل الملف بنسخة الجهاز فقط؛ ما قدرنا نقرأ نسخة السيرفر الآن.", en: "The file contains the device copy only; the server copy could not be read right now." },
  "account.export.failed": { ar: g("ما قدرنا نجهّز الملف. حاول مرة ثانية.", "ما قدرنا نجهّز الملف. حاولي مرة ثانية."), en: "The file could not be prepared. Try again." },

  "account.password.title": { ar: "كلمة السر", en: "Password" },
  "account.password.change": { ar: g("غيّر كلمة السر", "غيّري كلمة السر"), en: "Change password" },
  "account.password.google": { ar: "حسابك يدخل بقوقل وليس له كلمة سر عندنا.", en: "Your account signs in with Google and has no password with us." },

  "account.sessions.title": { ar: "الجلسات", en: "Sessions" },
  "account.sessions.body": { ar: "الخروج لا يمسح شيئًا: نسخة هذا الجهاز تبقى وتظهر لك عند دخولك مرة ثانية.", en: "Signing out deletes nothing: the copy on this device stays and reappears when you sign in again." },
  "account.sessions.pending": {
    ar: g("{n} سجل لم يُرفع بعد. يبقى على هذا الجهاز ويُرفع عند دخولك القادم. الأفضل تنتظر حتى يصير المؤشر «في حسابك».", "{n} سجل لم يُرفع بعد. يبقى على هذا الجهاز ويُرفع عند دخولك القادم. الأفضل تنتظرين حتى يصير المؤشر «في حسابك»."),
    en: "{n} records are not uploaded yet. They stay on this device and upload on your next sign-in. Best to wait until the badge says “In your account”.",
  },
  "account.sessions.logout": { ar: g("اخرج من هذا الجهاز", "اخرجي من هذا الجهاز"), en: "Sign out of this device" },
  "account.sessions.logoutAll": { ar: g("اخرج من كل الأجهزة", "اخرجي من كل الأجهزة"), en: "Sign out of all devices" },
  "account.sessions.logoutAll.partial": { ar: "طلعت من هذا الجهاز، لكن ما تأكد إغلاق الأجهزة الأخرى (لا اتصال).", en: "Signed out here, but closing the other devices could not be confirmed (no connection)." },

  "account.share.title": { ar: "مشاركة صورة مع الدعم", en: "Share a photo with support" },
  "account.share.body": {
    ar: g(
      "اختياري. ترفع صورة واحدة يراها صاحب الموقع فقط لمدة 48 ساعة، وتلغيها متى شئت. كل مرة تُفتح فيها الصورة تُسجَّل وتظهر لك هنا. بيانات الموقع المخفية في الصورة (مثل مكان التصوير) تُزال قبل الرفع.",
      "اختياري. ترفعين صورة واحدة يراها صاحب الموقع فقط لمدة 48 ساعة، وتلغينها متى شئتِ. كل مرة تُفتح فيها الصورة تُسجَّل وتظهر لك هنا. بيانات الموقع المخفية في الصورة (مثل مكان التصوير) تُزال قبل الرفع.",
    ),
    en: "Optional. You upload one photo that only the site owner can see for 48 hours, and you can revoke it any time. Every time it is opened is logged and shown here. Hidden data in the photo (such as location) is removed before upload.",
  },
  "account.share.pick": { ar: g("اختر صورة وشاركها", "اختاري صورة وشاركيها"), en: "Choose a photo and share it" },
  "account.share.uploading": { ar: "يرفع الصورة…", en: "Uploading the photo…" },
  "account.share.active": { ar: "صورة مشتركة حتى {time}", en: "A photo is shared until {time}" },
  "account.share.revoke": { ar: g("ألغِ المشاركة وامسح الصورة", "ألغي المشاركة وامسحي الصورة"), en: "Revoke and delete the photo" },
  "account.share.revoked": { ar: "أُلغيت المشاركة وانمسحت الصورة من السيرفر.", en: "The share was revoked and the photo deleted from the server." },
  "account.share.revokedKeptFile": { ar: g("أُلغيت المشاركة، لكن ما تأكد مسح الملف. أعد المحاولة.", "أُلغيت المشاركة، لكن ما تأكد مسح الملف. أعيدي المحاولة."), en: "The share was revoked, but deleting the file could not be confirmed. Try again." },
  "account.share.shared": { ar: "انرفعت الصورة وتمت مشاركتها 48 ساعة.", en: "The photo was uploaded and shared for 48 hours." },
  "account.share.tooBig": { ar: "الصورة أكبر من 8 ميجابايت أو ليست صورة.", en: "The file is larger than 8 MB or is not an image." },
  "account.share.noSupport": { ar: "لا يوجد حساب دعم يستقبل الصور حاليًا.", en: "There is no support account to receive photos right now." },
  "account.share.log": { ar: "السجل", en: "Log" },
  "account.share.event.created": { ar: "شاركت الصورة", en: "Photo shared" },
  "account.share.event.viewed": { ar: "فتحها الدعم", en: "Opened by support" },
  "account.share.event.revoked": { ar: "أُلغيت المشاركة", en: "Share revoked" },
  "account.share.logEmpty": { ar: "لا أحداث بعد.", en: "No events yet." },

  "account.admin.open": { ar: "لوحة المالك", en: "Owner dashboard" },

  "account.delete.title": { ar: "حذف الحساب", en: "Delete account" },
  "account.delete.body": {
    ar: "يمسح حسابك وكل ما يخصه من السيرفر: الملف الشخصي، التمارين، القياسات، الصور. بعد تأكيد السيرفر تُمسح نسخة هذا الجهاز أيضًا. لا تراجع بعدها.",
    en: "Deletes your account and everything tied to it from the server: profile, training, measurements, photos. Once the server confirms, the copy on this device is erased too. This cannot be undone.",
  },
  "account.delete.start": { ar: g("احذف حسابي", "احذفي حسابي"), en: "Delete my account" },
  "account.delete.step1.title": { ar: g("متأكد من حذف حسابك؟", "متأكدة من حذف حسابك؟"), en: "Delete your account?" },
  "account.delete.step1.body": { ar: g("نزّل نسخة من بياناتك أولًا إن أردت الاحتفاظ بها. الحذف نهائي.", "نزّلي نسخة من بياناتك أولًا إن أردتِ الاحتفاظ بها. الحذف نهائي."), en: "Download a copy of your data first if you want to keep it. Deletion is permanent." },
  "account.delete.step1.continue": { ar: g("نعم، كمّل", "نعم، كمّلي"), en: "Yes, continue" },
  "account.delete.step2.title": { ar: "التأكيد الأخير", en: "Final confirmation" },
  "account.delete.step2.body": { ar: g("اكتب إيميل حسابك كاملًا وكلمة السر.", "اكتبي إيميل حسابك كاملًا وكلمة السر."), en: "Type your account email in full, and your password." },
  "account.delete.confirmEmail": { ar: "إيميل الحساب", en: "Account email" },
  "account.delete.final": { ar: g("احذف نهائيًا", "احذفي نهائيًا"), en: "Delete permanently" },
  "account.delete.cancel": { ar: "إلغاء", en: "Cancel" },
  "account.delete.owner": { ar: "حساب المالك لا يُحذف من هنا.", en: "The owner account cannot be deleted from here." },
  "account.delete.localFailed": { ar: g("انحذف الحساب من السيرفر، لكن ما قدرنا نمسح نسخة هذا الجهاز. امسح بيانات الموقع من إعدادات المتصفح.", "انحذف الحساب من السيرفر، لكن ما قدرنا نمسح نسخة هذا الجهاز. امسحي بيانات الموقع من إعدادات المتصفح."), en: "The account was deleted from the server, but the copy on this device could not be erased. Clear the site’s data in your browser settings." },
});
