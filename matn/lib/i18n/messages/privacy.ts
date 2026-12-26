import { defineMessages, g } from "../core";

/**
 * سياسة الخصوصية. القاعدة: تصف ما يفعله التطبيق فعلًا (لا وعود قانونية)، وتُحدَّث مع كل تغيير في ما يُجمع أو أين يُحفظ.
 */
export const privacy = defineMessages({
  "privacy.title": { ar: "سياسة الخصوصية", en: "Privacy policy" },
  "privacy.updated": { ar: "آخر تحديث: 26 ديسمبر 2026", en: "Last updated: 26 December 2026" },
  "privacy.intro": {
    ar: "هذه الصفحة تشرح بكلام مباشر ما الذي يحفظه مَتن، وأين، ومن يقدر يراه. هي وصف لما يفعله التطبيق فعلًا وليست استشارة قانونية ولا ضمانًا. مَتن نسخة تجريبية.",
    en: "This page says plainly what Matn stores, where, and who can see it. It describes what the app actually does; it is not legal advice or a guarantee. Matn is a trial version.",
  },

  "privacy.local.title": { ar: "بدون حساب: كل شي على جهازك", en: "Without an account: everything stays on your device" },
  "privacy.local.body": {
    ar: g(
      "إذا استخدمت مَتن بدون حساب فكل ما تكتبه (التمارين والأوزان، القياسات، إجابات أسئلة البداية، الإعدادات، وأي تسجيل آخر) يُحفظ داخل متصفحك على هذا الجهاز فقط، ولا يُرسل لنا. مسح بيانات المتصفح أو حذف الموقع من الجهاز يمسحها، ولا نقدر نرجّعها لك.",
      "إذا استخدمتِ مَتن بدون حساب فكل ما تكتبينه (التمارين والأوزان، القياسات، إجابات أسئلة البداية، سجل الدورة إن سجلتِه، الإعدادات، وأي تسجيل آخر) يُحفظ داخل متصفحك على هذا الجهاز فقط، ولا يُرسل لنا. مسح بيانات المتصفح أو حذف الموقع من الجهاز يمسحها، ولا نقدر نرجّعها لك.",
    ),
    en: "If you use Matn without an account, everything you enter (training and weights, measurements, onboarding answers, a cycle log if you keep one, settings, and any other entry) is stored inside your browser on this device only and is not sent to us. Clearing the browser’s data removes it, and we cannot restore it.",
  },

  "privacy.account.title": { ar: "مع حساب: ما الذي يذهب للسيرفر", en: "With an account: what goes to the server" },
  "privacy.account.identity": {
    ar: "بيانات الحساب: الاسم، الإيميل، رقم الجوال، تاريخ الميلاد. كلمة السر لا نراها ولا نحفظها؛ يحفظ مزوّد الحسابات بصمتها المشفّرة فقط.",
    en: "Account details: name, email, mobile number, date of birth. We never see or store your password; the accounts provider keeps only its hash.",
  },
  "privacy.account.sync": {
    ar: g(
      "نسخة من سجلاتك حتى ترجع لك على أي جهاز: جلسات التمرين والمجموعات، قياسات الجسم، إجابات البداية والإعدادات والبرامج التي اخترتها، وأي سجل صحي تدخله بنفسك. هذه بيانات صحية حساسة، ولا نحفظها إلا لأنك فتحت حسابًا وطلبت حفظها. سجل الدورة وقياسات الجسم لا تُرفع إلا مشفَّرة بعبارة سر تضبطها أنت، وقبل ضبطها تبقى على جهازك. وما سجّلته على الجهاز قبل الدخول لا ينتقل لحسابك إلا إذا اخترت ذلك صراحةً.",
      "نسخة من سجلاتك حتى ترجع لك على أي جهاز: جلسات التمرين والمجموعات، قياسات الجسم، سجل الدورة إن سجلتِه، إجابات البداية والإعدادات والبرامج التي اخترتِها، وأي سجل صحي تدخلينه بنفسك. هذه بيانات صحية حساسة، ولا نحفظها إلا لأنك فتحتِ حسابًا وطلبتِ حفظها. سجل الدورة وقياسات الجسم لا تُرفع إلا مشفَّرة بعبارة سر تضبطينها أنتِ، وقبل ضبطها تبقى على جهازك. وما سجّلتِه على الجهاز قبل الدخول لا ينتقل لحسابك إلا إذا اخترتِ ذلك صراحةً.",
    ),
    en: "A copy of your records so they follow you to any device: workout sessions and sets, body measurements, a cycle log if you keep one, onboarding answers, settings and the programmes you chose, and any health entry you make yourself. These are sensitive health data, stored only because you opened an account and asked for them to be kept. The cycle log and body measurements are uploaded only encrypted with a passphrase you set; until you set it they stay on your device. What you recorded on the device before signing in moves into your account only if you explicitly choose so.",
  },
  "privacy.account.technical": {
    ar: "بيانات تقنية: كوكيز الجلسة (لتبقى داخلًا)، ووقت آخر دخول. لحماية صفحات التسجيل والدخول من المحاولات الآلية نحسب بصمة غير قابلة للعكس من عنوان الشبكة ونحفظها مؤقتًا (تُمسح خلال يومين)، ولا نحفظ العنوان نفسه.",
    en: "Technical data: session cookies (to keep you signed in) and the time of your last sign-in. To protect sign-up and sign-in from automated attempts we compute a non-reversible fingerprint of the network address and keep it briefly (removed within two days); the address itself is not stored.",
  },

  "privacy.where.title": { ar: "أين تُحفظ، ومن يعالجها", en: "Where it is stored and who processes it" },
  "privacy.where.body": {
    ar: "مَتن يعتمد على مزوّدين: Supabase لقاعدة البيانات والحسابات والمخزن الخاص بالصور، وVercel لاستضافة الموقع، وCloudflare Turnstile لفحص «أنك إنسان» في صفحات التسجيل (يرى عنوان الشبكة وبعض خصائص المتصفح أثناء الفحص)، وقوقل فقط إذا اخترت الدخول بحساب قوقل. خوادم هؤلاء قد تكون خارج المملكة العربية السعودية.",
    en: "Matn relies on these providers: Supabase for the database, accounts and private photo storage; Vercel to host the site; Cloudflare Turnstile for the human check on sign-up pages (it sees the network address and some browser properties during the check); and Google only if you choose to sign in with Google. Their servers may be outside Saudi Arabia.",
  },

  "privacy.who.title": { ar: "من يقدر يرى بياناتك", en: "Who can see your data" },
  "privacy.who.you": {
    ar: "قاعدة البيانات مضبوطة بحيث لا يقرأ أي حساب إلا صفوفه هو، ولهذا اختبار آلي يحاول القراءة والتعديل والحذف من حساب آخر ويتأكد أنها تفشل.",
    en: "The database is set so that an account can read only its own rows, and an automated test tries to read, change and delete from another account and checks that it fails.",
  },
  "privacy.who.owner": {
    ar: "صاحب الموقع يرى من لوحته: الاسم، الإيميل، رقم الجوال، تاريخ التسجيل، آخر دخول، وهل الحساب معطّل، ومعها أعداد إجمالية (كم حساب، كم تمرين). تاريخ الميلاد والجنس متاحان له أيضًا من القاعدة وإن لم تعرضهما اللوحة. اللوحة لا تعرض تمارينك ولا قياساتك ولا صورك ولا سجل الدورة. والأعداد الإجمالية حين يكون عدد المستخدمين قليلًا جدًا تدل عمليًا على نشاط أصحابها.",
    en: "From the dashboard the site owner sees: name, email, mobile number, sign-up date, last sign-in and whether the account is disabled, plus totals (how many accounts, how many workouts). Date of birth and sex are also available to the owner from the database even though the dashboard does not display them. The dashboard does not show your training, measurements, photos or cycle log. When there are very few users, the totals in practice reveal those users’ activity.",
  },
  "privacy.who.honest": {
    ar: g(
      "وبصراحة: سجل الدورة وقياسات الجسم تُشفَّر على جهازك بعبارة سر عندك وحدك قبل رفعها، فلا يقدر صاحب الموقع ولا المزوّد قراءتها (وإذا نسيت العبارة فلا أحد يقدر يرجّعها لك من السيرفر). باقي بياناتك على السيرفر (التمارين والأوزان، إجابات البداية والإعدادات والبرامج، سجل التغذية والجاهزية والاختبارات، بيانات الحساب) ليست مشفّرة بمفتاح عندك وحدك: من يملك صلاحية إدارة قاعدة البيانات نفسها (صاحب الموقع عبر لوحة المزوّد، والمزوّد) يستطيع تقنيًا الوصول إليها خارج التطبيق. وما يبقى ظاهرًا حتى للسجلات المشفَّرة: عددها وأوقات إنشائها وتعديلها وحجمها التقريبي. إذا كان هذا لا يناسبك فاستخدم مَتن بدون حساب.",
      "وبصراحة: سجل الدورة وقياسات الجسم تُشفَّر على جهازك بعبارة سر عندك وحدك قبل رفعها، فلا يقدر صاحب الموقع ولا المزوّد قراءتها (وإذا نسيتِ العبارة فلا أحد يقدر يرجّعها لك من السيرفر). باقي بياناتك على السيرفر (التمارين والأوزان، إجابات البداية والإعدادات والبرامج، سجل التغذية والجاهزية والاختبارات، بيانات الحساب) ليست مشفّرة بمفتاح عندك وحدك: من يملك صلاحية إدارة قاعدة البيانات نفسها (صاحب الموقع عبر لوحة المزوّد، والمزوّد) يستطيع تقنيًا الوصول إليها خارج التطبيق. وما يبقى ظاهرًا حتى للسجلات المشفَّرة: عددها وأوقات إنشائها وتعديلها وحجمها التقريبي. إذا كان هذا لا يناسبك فاستخدمي مَتن بدون حساب.",
    ),
    en: "And honestly: your cycle log and body measurements are encrypted on your device with a passphrase only you hold before upload, so neither the site owner nor the provider can read them (and if you forget the passphrase, nobody can recover them from the server for you). The rest of your data on the server (training and weights, onboarding answers, settings and programmes, nutrition, readiness and test logs, account details) is not encrypted with a key only you hold: whoever administers the database itself (the site owner through the provider’s console, and the provider) can technically reach it outside the app. What stays visible even for encrypted records: how many there are, when they were created and changed, and their approximate size. If that does not suit you, use Matn without an account.",
  },

  "privacy.share.title": { ar: "مشاركة صورة مع الدعم", en: "Sharing a photo with support" },
  "privacy.share.body": {
    ar: g(
      "اختيارية تمامًا. إذا شاركت صورة فصاحب الموقع يراها هي فقط، لمدة أقصاها 48 ساعة، وتقدر تلغيها في أي لحظة فتنمسح من السيرفر. كل مرة تُفتح الصورة تُسجَّل وتظهر لك في صفحة الحساب.",
      "اختيارية تمامًا. إذا شاركتِ صورة فصاحب الموقع يراها هي فقط، لمدة أقصاها 48 ساعة، وتقدرين تلغينها في أي لحظة فتنمسح من السيرفر. كل مرة تُفتح الصورة تُسجَّل وتظهر لك في صفحة الحساب.",
    ),
    en: "Entirely optional. If you share a photo, the site owner sees that one photo only, for at most 48 hours, and you can revoke it at any moment, which deletes it from the server. Every time the photo is opened is logged and shown to you on the account page.",
  },

  "privacy.not.title": { ar: "ما لا نفعله", en: "What we do not do" },
  "privacy.not.body": {
    ar: "لا إعلانات، ولا أدوات تتبع أو تحليلات من طرف ثالث، ولا بيع أو مشاركة لبياناتك مع أي جهة للتسويق. بياناتك الصحية لا تُستخدم للتسويق بأي حال. إذا تغيّر شيء من هذا تُحدَّث هذه الصفحة وتُطلب موافقتك من جديد قبل التفعيل.",
    en: "No ads, no third-party tracking or analytics tools, and no selling or sharing of your data with anyone for marketing. Your health data is never used for marketing. If any of this changes, this page is updated and your consent is asked again before it takes effect.",
  },

  "privacy.rights.title": { ar: "حقوقك وكيف تمارسها", en: "Your rights and how to use them" },
  "privacy.rights.body": {
    ar: g(
      "من صفحة الحساب مباشرة وبدون طلب من أحد: تنزّل نسخة كاملة من بياناتك (ملف JSON)، تصحّح بياناتك، وتحذف حسابك. حذف الحساب يمسح كل صفوفك وصورك من القاعدة والمخزن فورًا، وهو طريقة سحب موافقتك. النسخ الاحتياطية التي يأخذها مزوّد القاعدة تلقائيًا قد تبقى عنده إلى أن تنتهي مدتها.",
      "من صفحة الحساب مباشرة وبدون طلب من أحد: تنزّلين نسخة كاملة من بياناتك (ملف JSON)، تصحّحين بياناتك، وتحذفين حسابك. حذف الحساب يمسح كل صفوفك وصورك من القاعدة والمخزن فورًا، وهو طريقة سحب موافقتك. النسخ الاحتياطية التي يأخذها مزوّد القاعدة تلقائيًا قد تبقى عنده إلى أن تنتهي مدتها.",
    ),
    en: "Directly from the account page, without asking anyone: download a full copy of your data (a JSON file), correct your details, and delete your account. Deleting the account removes all your rows and photos from the database and storage immediately, and is how you withdraw consent. Automatic backups taken by the database provider may remain with it until they expire.",
  },

  "privacy.retention.title": { ar: "مدة الحفظ", en: "How long we keep it" },
  "privacy.retention.body": {
    ar: "بياناتك تبقى ما دام حسابك موجودًا. ما تحذفه من سجلاتك يبقى على السيرفر 30 يومًا على الأقل من لحظة وصول الحذف إليه (للتراجع)، ثم يُمسح نهائيًا في مهمة تنظيف يومية يشغّلها صاحب الموقع. صورة شاركتها مع الدعم يُمسح ملفها عند إلغائك المشاركة، أو بعد انتهاء مدتها عند أول تنظيف. الخروج من الحساب لا يمسح نسخة الجهاز.",
    en: "Your data is kept for as long as your account exists. Records you delete stay on the server for at least 30 days from the moment the deletion reached it (so you can undo), then are removed for good by a daily clean-up job the site owner runs. The file of a photo you shared with support is erased when you revoke the share, or after it expires at the next clean-up. Signing out does not erase the copy on the device.",
  },

  "privacy.minors.title": { ar: "من هم دون 18", en: "People under 18" },
  "privacy.minors.body": {
    ar: "لا نفتح حسابًا لمن عمره أقل من 13 سنة. من 13 إلى 17 يُطلب إقرار بعلم ولي الأمر، ويبدأ البرنامج بمستوى مبتدئ مع ملاحظة التمرين بإشراف بالغ.",
    en: "We do not open accounts for anyone under 13. Ages 13 to 17 must confirm that a parent or guardian knows, and the programme starts at beginner level with a note to train under adult supervision.",
  },

  "privacy.limits.title": { ar: "حدود هذه الصفحة", en: "The limits of this page" },
  "privacy.limits.body": {
    ar: "نبذل جهدنا في الحماية (اتصال مشفّر، صلاحيات على كل جدول، اختبارات آلية)، لكن لا يوجد نظام بلا ثغرات ولا نعدك بذلك. هذه الصفحة تصف التخزين والحسابات؛ أي ميزة جديدة ترسل بياناتك لجهة أخرى تُضاف هنا قبل تفعيلها.",
    en: "We work to protect your data (encrypted connections, permissions on every table, automated tests), but no system is free of flaws and we do not promise that. This page covers storage and accounts; any new feature that sends your data elsewhere is added here before it is switched on.",
  },
  "privacy.back": { ar: g("ارجع", "ارجعي"), en: "Back" },
});
