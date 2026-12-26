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

  "account.welcome": { ar: "تم الدخول. بياناتك تتزامن مع حسابك.", en: "Signed in. Your data is syncing with your account." },

  "account.profile.title": { ar: "بياناتي", en: "My details" },
  "account.profile.incomplete": { ar: g("أكمل بياناتك: رقم الجوال أو تاريخ الميلاد ناقص.", "أكملي بياناتك: رقم الجوال أو تاريخ الميلاد ناقص."), en: "Complete your details: mobile number or date of birth is missing." },
  "account.profile.email.hint": { ar: "الإيميل لا يتغير من هنا.", en: "The email cannot be changed here." },
  "account.profile.save": { ar: g("احفظ", "احفظي"), en: "Save" },
  "account.profile.saved": { ar: "انحفظت بياناتك.", en: "Your details are saved." },

  "account.plan.title": { ar: "الخطة", en: "Plan" },
  "account.plan.free": { ar: "المجانية: كل الميزات مفتوحة الآن، ولا يوجد دفع في الموقع.", en: "Free: every feature is open now, and there is no payment on the site." },

  "account.export.title": { ar: "نسخة من بياناتي", en: "A copy of my data" },
  "account.export.body": {
    ar: "ملف واحد فيه كل ما على هذا الجهاز وكل ما يحفظه السيرفر عنك: الملف الشخصي، التمارين، القياسات، وسجل مشاركة الصور. سجل الدورة وقياسات الجسم تظهر مقروءة في قسم «الجهاز» من الملف فقط (نسخة هذا الجهاز)، وفي قسم «السيرفر» تظهر مشفَّرة كما هي محفوظة هناك. الملف يُصنع على جهازك ولا يُرسل لأي مكان.",
    en: "One file with everything on this device and everything the server stores about you: profile, training, measurements and the photo-sharing log. The cycle log and body measurements are readable only in the file’s “device” part (this device’s copy); in the “server” part they appear encrypted, as stored there. The file is built on your device and is not sent anywhere.",
  },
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
  // بيانات الضيف بعد الدخول (AUD-01): قرار صريح، لا نقل صامت.
  "account.guest.title": { ar: "على هذا الجهاز بيانات بلا حساب", en: "This device has data that belongs to no account" },
  "account.guest.body": {
    ar: g("وجدنا {n} سجل محفوظ على هذا الجهاز قبل الدخول. اختر ماذا يحصل لها. لن يُنقل ولن يُرفع أي شي قبل اختيارك.", "وجدنا {n} سجل محفوظ على هذا الجهاز قبل الدخول. اختاري ماذا يحصل لها. لن يُنقل ولن يُرفع أي شي قبل اختيارك."),
    en: "We found {n} records saved on this device before you signed in. Choose what happens to them. Nothing is moved or uploaded until you choose.",
  },
  "account.guest.account": { ar: "الحساب الداخل الآن:", en: "Signed-in account:" },
  "account.guest.move": { ar: g("انقل بيانات هذا الجهاز إلى هذا الحساب", "انقلي بيانات هذا الجهاز إلى هذا الحساب"), en: "Move this device’s data into this account" },
  "account.guest.keep": { ar: g("أبقها على الجهاز فقط", "أبقيها على الجهاز فقط"), en: "Keep it on this device only" },
  "account.guest.moveHint": {
    ar: g("النقل: السجلات تصير ملك هذا الحساب وتُرفع إليه. اختره فقط إذا كانت هذه بياناتك أنت وهذا حسابك أنت.", "النقل: السجلات تصير ملك هذا الحساب وتُرفع إليه. اختاريه فقط إذا كانت هذه بياناتك أنتِ وهذا حسابك أنتِ."),
    en: "Move: the records become this account’s and are uploaded to it. Choose it only if this is your data and your account.",
  },
  "account.guest.keepHint": {
    ar: g("الإبقاء: تبقى على هذا الجهاز خارج الحساب ولا تُرفع. تجدها عند الخروج من الحساب، وتقدر تنقلها لاحقًا من صفحة الحساب.", "الإبقاء: تبقى على هذا الجهاز خارج الحساب ولا تُرفع. تجدينها عند الخروج من الحساب، وتقدرين تنقلينها لاحقًا من صفحة الحساب."),
    en: "Keep: they stay on this device outside the account and are not uploaded. You will find them when you sign out, and you can move them later from the account page.",
  },
  "account.guest.moved": { ar: "انتقل {n} سجل من هذا الجهاز لحسابك، ويُرفع الآن.", en: "{n} records moved from this device to your account and are uploading now." },
  "account.guest.kept": { ar: "بقيت بيانات الجهاز خارج الحساب. لم يُرفع منها شي.", en: "The device’s data stays outside the account. None of it was uploaded." },
  "account.guest.failed": { ar: g("ما قدرنا ننفذ اختيارك. لم يتغير شي؛ حاول مرة ثانية.", "ما قدرنا ننفذ اختيارك. لم يتغير شي؛ حاولي مرة ثانية."), en: "We could not apply your choice. Nothing changed; try again." },
  "account.guest.section.title": { ar: "بيانات على هذا الجهاز خارج الحساب", en: "Data on this device outside the account" },
  "account.guest.section.body": {
    ar: g("على هذا الجهاز {n} سجل اخترت إبقاءه خارج الحساب. لا يُرفع، وتراه عند الخروج من الحساب.", "على هذا الجهاز {n} سجل اخترتِ إبقاءه خارج الحساب. لا يُرفع، وترينه عند الخروج من الحساب."),
    en: "This device holds {n} records you chose to keep outside the account. They are not uploaded, and you see them when signed out.",
  },
  "account.guest.section.action": { ar: g("انقلها إلى هذا الحساب", "انقليها إلى هذا الحساب"), en: "Move them into this account" },

  // تشفير البيانات الخاصة على الجهاز.
  "account.vault.title": { ar: "تشفير بياناتك الخاصة", en: "Encryption of your private data" },
  "account.vault.what": {
    ar: g(
      "سجل الدورة وقياسات الجسم تُشفَّر على جهازك قبل رفعها، بعبارة سر تختارها أنت ولا تغادر جهازك. السيرفر يحفظ نصًا مشفَّرًا فقط: لا صاحب الموقع ولا مزوّد قاعدة البيانات يقدر يقرأها. باقي بياناتك (التمارين والأوزان والإعدادات) لا تُشفَّر بهذه الطريقة.",
      "سجل الدورة وقياسات الجسم تُشفَّر على جهازك قبل رفعها، بعبارة سر تختارينها أنتِ ولا تغادر جهازك. السيرفر يحفظ نصًا مشفَّرًا فقط: لا صاحب الموقع ولا مزوّد قاعدة البيانات يقدر يقرأها. باقي بياناتك (التمارين والأوزان والإعدادات) لا تُشفَّر بهذه الطريقة.",
    ),
    en: "Your cycle log and body measurements are encrypted on your device before upload, with a passphrase you choose that never leaves your device. The server stores ciphertext only: neither the site owner nor the database provider can read them. The rest of your data (training, weights, settings) is not encrypted this way.",
  },
  "account.vault.warning": {
    ar: g(
      "انتبه: إذا نسيت عبارة السر فلا أحد يقدر يرجّعها، ولا نحن. ما رُفع من سجل الدورة وقياسات الجسم يصير غير قابل للقراءة من السيرفر نهائيًا. النسخة الموجودة على أجهزتك تبقى كما هي. اكتب العبارة في مكان آمن.",
      "انتبهي: إذا نسيتِ عبارة السر فلا أحد يقدر يرجّعها، ولا نحن. ما رُفع من سجل الدورة وقياسات الجسم يصير غير قابل للقراءة من السيرفر نهائيًا. النسخة الموجودة على أجهزتك تبقى كما هي. اكتبي العبارة في مكان آمن.",
    ),
    en: "Be aware: if you forget the passphrase nobody can recover it, including us. Cycle-log and body-measurement entries already uploaded become permanently unreadable from the server. The copies on your devices stay as they are. Write the passphrase down somewhere safe.",
  },
  "account.vault.status.none": {
    ar: g("لم تضبط عبارة سر بعد: سجل الدورة وقياسات الجسم تبقى على هذا الجهاز ولا تُرفع حتى تضبطها.", "لم تضبطي عبارة سر بعد: سجل الدورة وقياسات الجسم تبقى على هذا الجهاز ولا تُرفع حتى تضبطيها."),
    en: "No passphrase set yet: your cycle log and body measurements stay on this device and are not uploaded until you set one.",
  },
  "account.vault.status.locked": {
    ar: g("عبارة السر مضبوطة لحسابك لكنها غير مُدخلة على هذا الجهاز. أدخلها لتظهر بياناتك الخاصة هنا وتُرفع الجديدة.", "عبارة السر مضبوطة لحسابك لكنها غير مُدخلة على هذا الجهاز. أدخليها لتظهر بياناتك الخاصة هنا وتُرفع الجديدة."),
    en: "A passphrase is set for your account but has not been entered on this device. Enter it to see your private data here and upload new entries.",
  },
  "account.vault.status.unlocked": { ar: "مفعّل على هذا الجهاز: بياناتك الخاصة تُرفع مشفَّرة.", en: "Active on this device: your private data is uploaded encrypted." },
  "account.vault.status.unknown": { ar: "ما قدرنا نتحقق من حالة التشفير الآن.", en: "We could not check the encryption status right now." },
  "account.vault.offline": {
    ar: g("تأكد من النت وأعد فتح الصفحة. إلى ذلك الحين بياناتك الخاصة تبقى على هذا الجهاز ولا تُرفع.", "تأكدي من النت وأعيدي فتح الصفحة. إلى ذلك الحين بياناتك الخاصة تبقى على هذا الجهاز ولا تُرفع."),
    en: "Check your connection and reopen the page. Until then your private data stays on this device and is not uploaded.",
  },
  "account.vault.held": { ar: "{n} سجل خاص ينتظر على هذا الجهاز ولم يُرفع.", en: "{n} private records are waiting on this device and have not been uploaded." },
  "account.vault.field.new": { ar: "عبارة السر", en: "Passphrase" },
  "account.vault.field.repeat": { ar: g("أعد كتابة عبارة السر", "أعيدي كتابة عبارة السر"), en: "Repeat the passphrase" },
  "account.vault.field.current": { ar: "عبارة السر الحالية", en: "Current passphrase" },
  "account.vault.field.hint": {
    ar: "{n} أحرف على الأقل. جملة طويلة أقوى من كلمة قصيرة، ولا تجعلها نفس كلمة سر الحساب.",
    en: "At least {n} characters. A long phrase is stronger than a short word, and it should differ from your account password.",
  },
  "account.vault.action.setup": { ar: g("فعّل التشفير", "فعّلي التشفير"), en: "Turn on encryption" },
  "account.vault.action.unlock": { ar: g("أدخل العبارة على هذا الجهاز", "أدخلي العبارة على هذا الجهاز"), en: "Enter the passphrase on this device" },
  "account.vault.action.change": { ar: g("غيّر عبارة السر", "غيّري عبارة السر"), en: "Change the passphrase" },
  "account.vault.action.reset": { ar: g("ابدأ بعبارة سر جديدة", "ابدئي بعبارة سر جديدة"), en: "Start over with a new passphrase" },
  "account.vault.action.openChange": { ar: "تغيير عبارة السر", en: "Change passphrase" },
  "account.vault.action.forgot": { ar: g("نسيت العبارة؟", "نسيتِ العبارة؟"), en: "Forgot the passphrase?" },
  "account.vault.cancel": { ar: "إلغاء", en: "Cancel" },
  "account.vault.ready": { ar: "التشفير مفعّل. بياناتك الخاصة تُرفع الآن مشفَّرة.", en: "Encryption is on. Your private data is now uploading encrypted." },
  "account.vault.unlocked": { ar: "تم. بياناتك الخاصة تظهر الآن على هذا الجهاز.", en: "Done. Your private data now appears on this device." },
  "account.vault.changed": { ar: "تغيّرت عبارة السر. أجهزتك الأخرى ستطلب العبارة الجديدة.", en: "The passphrase was changed. Your other devices will ask for the new one." },
  "account.vault.error.short": { ar: "عبارة السر قصيرة: {n} أحرف على الأقل.", en: "The passphrase is too short: at least {n} characters." },
  "account.vault.error.mismatch": { ar: "العبارتان غير متطابقتين.", en: "The two passphrases do not match." },
  "account.vault.error.wrong": { ar: "عبارة السر غير صحيحة.", en: "The passphrase is not correct." },
  "account.vault.error.exists": { ar: g("عبارة السر مضبوطة لحسابك من جهاز آخر. أدخلها هنا.", "عبارة السر مضبوطة لحسابك من جهاز آخر. أدخليها هنا."), en: "A passphrase was already set for your account from another device. Enter it here." },
  "account.vault.error.missing": { ar: "لا توجد عبارة سر مضبوطة لهذا الحساب.", en: "No passphrase is set for this account." },
  "account.vault.error.network": { ar: g("ما قدرنا نتصل بالسيرفر. لم يتغير شي؛ حاول مرة ثانية.", "ما قدرنا نتصل بالسيرفر. لم يتغير شي؛ حاولي مرة ثانية."), en: "We could not reach the server. Nothing changed; try again." },
  "account.vault.reset.title": { ar: "البدء بعبارة سر جديدة", en: "Start over with a new passphrase" },
  "account.vault.reset.body": {
    ar: "ما رُفع سابقًا من سجل الدورة وقياسات الجسم بالعبارة القديمة سيبقى على السيرفر غير قابل للقراءة إلى الأبد، ولن يظهر على أجهزة جديدة. ما هو محفوظ على أجهزتك الآن يبقى كما هو. لا يمكن التراجع.",
    en: "Cycle-log and body-measurement entries uploaded earlier with the old passphrase will stay on the server unreadable forever and will not appear on new devices. What is saved on your devices now stays as it is. This cannot be undone.",
  },
  "account.vault.reset.confirm": { ar: g("نعم، ابدأ من جديد", "نعم، ابدئي من جديد"), en: "Yes, start over" },
  "account.vault.prompt.none.title": { ar: "بياناتك الخاصة لم تُرفع بعد", en: "Your private data has not been uploaded yet" },
  "account.vault.prompt.none.body": {
    ar: g("{n} سجل من سجل الدورة أو قياسات الجسم ينتظر على هذا الجهاز. هذه البيانات لا تُرفع إلا مشفَّرة بعبارة سر تختارها أنت.", "{n} سجل من سجل الدورة أو قياسات الجسم ينتظر على هذا الجهاز. هذه البيانات لا تُرفع إلا مشفَّرة بعبارة سر تختارينها أنتِ."),
    en: "{n} cycle-log or body-measurement records are waiting on this device. This data is uploaded only encrypted with a passphrase you choose.",
  },
  "account.vault.prompt.none.action": { ar: g("اضبط عبارة السر", "اضبطي عبارة السر"), en: "Set a passphrase" },
  "account.vault.prompt.locked.title": { ar: "عبارة السر مطلوبة على هذا الجهاز", en: "The passphrase is needed on this device" },
  "account.vault.prompt.locked.body": {
    ar: "{n} سجل خاص لم يُقرأ أو لم يُرفع لأن عبارة السر غير مُدخلة على هذا الجهاز.",
    en: "{n} private records could not be read or uploaded because the passphrase has not been entered on this device.",
  },
  "account.vault.prompt.locked.action": { ar: g("أدخل العبارة", "أدخلي العبارة"), en: "Enter the passphrase" },
  "account.vault.prompt.later": { ar: "لاحقًا", en: "Later" },
  "account.vault.prompt.safe": { ar: "لم يضع شي: السجلات محفوظة على هذا الجهاز كما هي، وباقي بياناتك تتزامن عادي.", en: "Nothing is lost: the records are saved on this device as they are, and the rest of your data syncs normally." },
});
