import { defineMessages, g } from "../core";

/** نصوص الإعدادات وصفحة الحقوق والمصادر. */
export const settings = defineMessages({
  "settings.title": { ar: "الإعدادات", en: "Settings" },
  "settings.appearance": { ar: "المظهر", en: "Appearance" },
  "settings.voice": { ar: "اللغة وصيغة الخطاب", en: "Language and voice" },
  "settings.voice.hint": { ar: "تغيّر صيغة كل النصوص: مذكر، مؤنث، أو إنجليزي.", en: "Changes how all text addresses you: masculine, feminine, or English." },
  "settings.figure": { ar: "شكل المجسم", en: "Body figure" },
  "settings.figure.hint": { ar: "المجسم اللي يطلع في شاشة الجسم وصفحات التمارين.", en: "The figure shown on the Body screen and exercise pages." },
  "settings.figure.male": { ar: "رجل", en: "Man" },
  "settings.figure.female": { ar: "امرأة", en: "Woman" },
  "settings.units": { ar: "وحدة الوزن", en: "Weight unit" },
  "settings.units.hint": { ar: "الأوزان تنحفظ بدقة وتنعرض بالوحدة اللي تختارها؛ التبديل ما يغيّر سجلاتك.", en: "Weights are stored exactly and shown in the unit you choose; switching never changes your records." },
  "settings.units.kg": { ar: "كيلو (كجم)", en: "Kilograms (kg)" },
  "settings.units.lb": { ar: "رطل (lb)", en: "Pounds (lb)" },
  "settings.saved": { ar: "انحفظ.", en: "Saved." },
  "settings.saveFailed": { ar: g("ما قدرنا نحفظ الإعداد. حاول مرة ثانية.", "ما قدرنا نحفظ الإعداد. حاولي مرة ثانية."), en: "The setting could not be saved. Try again." },

  "settings.offline": { ar: "العمل بدون نت", en: "Offline use" },
  "settings.offline.body": {
    ar: "الصفحات والمجسم وفهرس التمارين تنحفظ تلقائيًا بعد أول زيارة. شرح كل تمرين وصوره تنحفظ لما تفتحه، أو كلها مرة واحدة من هنا.",
    en: "Pages, the figure and the exercise index are saved automatically after the first visit. Each exercise’s description and images are saved when you open it, or all at once from here.",
  },
  "settings.offline.download": { ar: g("حمّل المكتبة للعمل بدون نت", "حمّلي المكتبة للعمل بدون نت"), en: "Download the library for offline use" },
  "settings.offline.downloading": { ar: "يحمّل: {done} من {total} ملف", en: "Downloading: {done} of {total} files" },
  "settings.offline.size": { ar: "{mb} ميجابايت", en: "{mb} MB" },
  "settings.offline.cancel": { ar: g("أوقف التحميل", "أوقفي التحميل"), en: "Stop download" },
  "settings.offline.done": { ar: "المكتبة محفوظة للعمل بدون نت: {total} ملف، {mb} ميجابايت.", en: "The library is saved for offline use: {total} files, {mb} MB." },
  "settings.offline.partial": {
    ar: g("انحفظ {done} من {total} ملف. {failed} ما تحمّل؛ تأكد من الاتصال وكمّل.", "انحفظ {done} من {total} ملف. {failed} ما تحمّل؛ تأكدي من الاتصال وكمّلي."),
    en: "{done} of {total} files saved. {failed} failed; check your connection and continue.",
  },
  "settings.offline.resume": { ar: g("كمّل التحميل", "كمّلي التحميل"), en: "Continue download" },
  "settings.offline.unsupported": {
    ar: "الحفظ للعمل بدون نت غير مفعّل في هذا المتصفح أو في وضع التصفح الخاص.",
    en: "Offline saving is not active in this browser or in private browsing.",
  },
  "settings.offline.estimate": { ar: "الحجم التقريبي {mb} ميجابايت ({count} صورة + شروح التمارين). الأفضل على واي فاي.", en: "About {mb} MB ({count} images plus descriptions). Best done on Wi-Fi." },
  "settings.offline.storage": { ar: "المستخدم من مساحة المتصفح: {used} من {quota} ميجابايت", en: "Browser storage used: {used} of {quota} MB" },
  "settings.offline.persisted": { ar: "التخزين الدائم مفعّل: المتصفح ما يمسح بياناتك تلقائيًا.", en: "Persistent storage is on: the browser will not clear your data on its own." },
  "settings.offline.notPersisted": {
    ar: g("التخزين الدائم غير مفعّل: ثبّت الموقع على الشاشة الرئيسية حتى تثبت بياناتك.", "التخزين الدائم غير مفعّل: ثبّتي الموقع على الشاشة الرئيسية حتى تثبت بياناتك."),
    en: "Persistent storage is off: install the site to your Home Screen to keep your data.",
  },

  "settings.install": { ar: "التثبيت على الجهاز", en: "Install on this device" },
  "settings.install.open": { ar: g("اعرض طريقة التثبيت", "اعرضي طريقة التثبيت"), en: "Show how to install" },
  "settings.about": { ar: "عن مَتن", en: "About Matn" },
  "settings.about.body": { ar: "مدرب شخصي للنادي يشتغل من المتصفح وبدون نت. نسخة تجريبية.", en: "A personal gym coach that runs in the browser and offline. Trial version." },
  "settings.about.credits": { ar: "الحقوق والمصادر", en: "Credits and sources" },
  "settings.sync": { ar: "حفظ البيانات", en: "Data saving" },

  "credits.title": { ar: "الحقوق والمصادر", en: "Credits and sources" },
  "credits.intro": {
    ar: "مَتن مبني على أعمال مفتوحة. هذي قائمتها ورخصها كما هي، ومنها ما حقوقه غير محسومة ونقولها بصراحة.",
    en: "Matn is built on open work. This is the list with its licences as they are, including the parts whose rights are unsettled.",
  },
  "credits.body.title": { ar: "المجسم ثلاثي الأبعاد", en: "The 3D figure" },
  "credits.body.source": { ar: "المصدر", en: "Source" },
  "credits.body.license": { ar: "نص الرخصة", en: "Licence text" },
  "credits.body.shareAlike": {
    ar: "الملفات المشتقة (مجسم الرجل، مجسم المرأة، والرسم المسطّح البديل) منشورة بنفس الرخصة. شرط المشاركة بالمثل يخص المجسم فقط.",
    en: "The derived files (male figure, female figure and the flat fallback drawing) are published under the same licence. The share-alike term covers the figure only.",
  },
  "credits.body.female": {
    ar: "مجسم المرأة مشتق من مجسم الرجل بتعديل النِّسب، وليس تشريحًا نسائيًا حقيقيًا.",
    en: "The female figure is derived from the male one by changing proportions; it is not true female anatomy.",
  },
  "credits.body.download": { ar: "ملف الرخصة المرفق مع المجسم", en: "Licence file shipped with the figure" },
  "credits.exercises.title": { ar: "بيانات التمارين", en: "Exercise data" },
  "credits.exercises.data": {
    ar: "أسماء وخطوات {source} تمرين من مشروع free-exercise-db (رخصة The Unlicense، ملك عام). {added} تمرين والنصوص العربية كتبناها نحن.",
    en: "Names and steps of {source} exercises come from the free-exercise-db project (The Unlicense, public domain). {added} exercises and the Arabic text were written by us.",
  },
  "credits.exercises.review": {
    ar: "{reviewed} تمرين شرحه العربي مكتوب ومراجَع مرتين (مراجعة آلية، لا مدرب بشري). الباقي يظهر باسمه العربي والنص الإنجليزي الأصلي.",
    en: "{reviewed} exercises have Arabic descriptions written and reviewed twice (by software, not a human coach). The rest show their Arabic name and the original English text.",
  },
  "credits.images.title": { ar: "صور التمارين", en: "Exercise images" },
  "credits.images.status": { ar: "حقوق الصور: غير مؤكدة", en: "Image rights: unverified" },
  "credits.images.body": {
    ar: "الصور من نفس مشروع free-exercise-db، وهو أخذها من مشروع أقدم (wrkout/exercises.json). صاحب المشروع يقول صراحة إنه لا يجوز افتراض أنها ملك عام. نستخدمها في هذي النسخة التجريبية الخاصة فقط، ولن تُنشر النسخة العامة قبل التحقق من حقوقها أو استبدالها.",
    en: "The images come from the same free-exercise-db project, which took them from an older project (wrkout/exercises.json). Its maintainer states that they must not be assumed to be public domain. We use them in this private trial only; a public release will not ship before their rights are verified or they are replaced.",
  },
  "credits.images.owner": {
    ar: g("لو أنت صاحب حق في صورة وتبي إزالتها، راسلنا ونشيلها.", "لو أنتِ صاحبة حق في صورة وتبين إزالتها، راسلينا ونشيلها."),
    en: "If you hold rights to an image and want it removed, contact us and we will take it down.",
  },
  "credits.videos": { ar: "لا توجد مقاطع فيديو في هذي النسخة: ما تحققنا من أي مقطع فما عرضنا شي.", en: "There are no videos in this version: none has been verified, so none is shown." },
  "credits.fonts.title": { ar: "الخطوط", en: "Fonts" },
  "credits.fonts.body": {
    ar: "IBM Plex Sans Arabic و Alexandria، كلاهما برخصة SIL Open Font License 1.1، ويُخدَّمان من نفس الموقع بدون أي طلب لطرف ثالث.",
    en: "IBM Plex Sans Arabic and Alexandria, both under the SIL Open Font License 1.1, served from this site with no third-party requests.",
  },
  "credits.libs.title": { ar: "المكتبات البرمجية", en: "Software libraries" },
  "credits.libs.license": { ar: "الرخصة", en: "Licence" },
  "credits.own.title": { ar: "ما صنعناه", en: "What we made" },
  "credits.own.body": { ar: "الشعار، الأيقونات، رسومات دليل التثبيت، والنصوص العربية من صنع المشروع.", en: "The logo, app icons, install-guide illustrations and Arabic text are the project’s own work." },
});
