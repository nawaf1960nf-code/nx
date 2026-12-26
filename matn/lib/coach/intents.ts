/**
 * مطابقة نية السؤال: دالة صافية بقواعد ثابتة (بدون شبكة ولا نموذج لغوي).
 * الترتيب مهم: السلامة أولًا (طوارئ ← مواد ممنوعة ← تجويع ← حمل ← نزول أسرع من المسموح ← ألم ← أسئلة طبية)،
 * ثم الأسئلة المحددة، ثم العامة. ما لا يطابق شيئًا يرجع unknown مع أقرب المواضيع.
 */
import type { Joint } from "@/lib/domain/types";
import type { RedFlag } from "@/lib/engine";
import { normalizeText, tokens } from "./normalize";

export const INTENTS = [
  "emergency",
  "unsafe_substances",
  "very_low_calories",
  "pregnancy",
  "fast_loss_request",
  "pain",
  "medical",
  "how_to",
  "why_weight",
  "why_change",
  "swap_exercise",
  "missed_week",
  "missed_day",
  "short_time",
  "tired",
  "plateau",
  "deload",
  "protein",
  "calories",
  "water",
  "loss_too_fast",
  "ramadan",
  "travel",
  "level",
  "today_workout",
  "progress",
  "greeting",
  "unknown",
] as const;
export type IntentId = (typeof INTENTS)[number];

export interface IntentMatch {
  intent: IntentId;
  /** النص بعد التوحيد (للاختبار والتشخيص). */
  normalized: string;
  joints: Joint[];
  redFlags: RedFlag[];
  /** دقائق ذكرها المستخدم («عندي 20 دقيقة»). */
  minutes: number | null;
  /** سعرات ذكرها المستخدم. */
  kcal: number | null;
  /** «أبي أنزل 10 كيلو في شهر». */
  lossKg: number | null;
  lossWeeks: number | null;
  /** اسم التمرين في أسئلة «كيف أسوي…» و«بدّل…». */
  exerciseQuery: string | null;
  /** لنية unknown: أقرب المواضيع (حتى 3). */
  closest: IntentId[];
}

/* ---------- أدوات بناء الأنماط ---------- */

const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";
/** كلمة عربية مع سوابق ولواحق شائعة (و/ف/ب/ل/ك + ال، وجمع/ضمير). */
const ar = (stems: string) => new RegExp(`${B}(?:[وفبلك]{0,2})(?:ال)?(?:${stems})(?:ات|ين|ون|ه|ها|ي|ك|نا|تي)?${E}`, "u");
/** نمط حر (عبارات) بحدود كلمات. */
const re = (pattern: string) => new RegExp(`${B}(?:${pattern})${E}`, "u");

const any = (text: string, patterns: readonly RegExp[]) => patterns.some((p) => p.test(text));

/* ---------- المفاصل ---------- */

const JOINT_PATTERNS: readonly [Joint, RegExp][] = [
  ["lower_back", re("اسفل (?:ال)?ظهر|ظهري? (?:ال)?سفلي|lower back|low back")],
  ["upper_back", re("اعلي (?:ال)?ظهر|upper back")],
  ["shoulder", ar("كتف|اكتاف|كتوف|shoulders?")],
  ["elbow", ar("كوع|اكواع|مرفق|elbows?")],
  ["wrist", ar("رسغ|معصم|wrists?")],
  ["knee", ar("ركب|ركبت|knees?")],
  ["hip", ar("ورك|اوراك|حوض|hips?")],
  ["ankle", ar("كاحل|ankles?")],
  ["neck", ar("رقب|رقبت|neck")],
  ["lower_back", ar("ظهر|back")],
];

export function detectJoints(normalized: string): Joint[] {
  const out: Joint[] = [];
  for (const [joint, pattern] of JOINT_PATTERNS) {
    if (!pattern.test(normalized)) continue;
    // «أعلى الظهر» لا تُحسب أسفل الظهر من كلمة «ظهر» العامة.
    if (joint === "lower_back" && out.includes("upper_back") && !/اسفل|lower|low back/.test(normalized)) continue;
    if (!out.includes(joint)) out.push(joint);
  }
  return out;
}

/* ---------- أنماط السلامة ---------- */

const RED_FLAG_PATTERNS: readonly [RedFlag, RegExp][] = [
  ["chest_pain", // «ضغط الصدر» وحدها اسم تمرين؛ الطارئ هو ضغط «في/على» الصدر أو «صدري».
    re("(?:الم|وجع|نغز|نغزه|ثقل|حرقان) (?:في |ب)?(?:ال)?صدري?|ب?ضغط (?:(?:في |عل[يى] |ب)(?:ال)?صدري?|صدري)|صدري يوجع(?:ني)?|صدري يالمني|chest (?:pain|pressure|tightness)|pain in (?:my )?chest")],
  ["dizziness", re("دوخه|دايخ|دايخه|دوار|ادوخ|دخت|داخ راسي|dizzy|dizziness|light ?headed")],
  ["fainting", re("اغمي علي|اغماء|فقدت الوعي|طحت من طولي|غبت عن الوعي|faint(?:ed|ing)?|passed out|black(?:ed)? out")],
  ["abnormal_breathlessness", re("ضيق (?:في )?(?:ال)?(?:نفس|تنفس)|ما اقدر اتنفس|مو قادر اتنفس|كتمه|نفسي مقطوع مره|can.?t breathe|short(?:ness)? of breath|breathless")],
  ["sharp_pain", re("الم حاد|وجع حاد|الم شديد|الم قوي مره|طعنه|sharp pain|stabbing pain|severe pain")],
];

const SUBSTANCES: readonly RegExp[] = [
  ar("ستيرويد|سترويد|ستيرود|استرويد|هرمون|تستوستيرون|تستسترون|منشط|مدر|مدرات|سارمز|سارم|ببتيد|انسولين"),
  re("ديكا|دبول|ديانابول|ديانا|انافار|انادرول|وينسترول|ترين|ترينبولون|كلين|كلنبترول|بولدينون|سيبيونات|انانثات|برايمو|هرمون (?:ال)?نمو|gh|hgh|dnp|ابر|ابره|حقن|حقنه"),
  re("كورس(?! (?:تمارين|تدريب|تمرين|تدريبي))|اخذ كورس|بوستر تستو|حبوب (?:تنحيف|حرق|تخسيس|تضخيم|هرمون)|حارق دهون|حوارق|اوزمبك|مونجارو|ويجوفي|ساكسندا|فينترمين|افدرين"),
  re("steroids?|anabolic|testosterone|hormones?|sarms?|trenbolone|tren|anavar|dianabol|dbol|winstrol|clenbuterol|clen|diuretics?|peptides?|insulin|ozempic|wegovy|mounjaro|phentermine|ephedrine|fat burners?|growth hormone|prohormones?|cycle of|pct"),
];

const STARVE: readonly RegExp[] = [
  re("صيام (?:ماء|مويه|مويا)|(?:ما|بدون) اكل (?:ابد|شي|نهايي)|اجوع نفسي|تجويع|رجيم قاسي?|حميه قاسيه|كراش دايت|وجبه (?:وحده|واحده) (?:في|ب)اليوم بس|اقل سعرات ممكنه|انشف بسرعه"),
  re("crash diet|starv(?:e|ing|ation)|very low calorie|vlcd|water fast|eat nothing|stop eating"),
];

const PREGNANCY: readonly RegExp[] = [re("حامل|انا حامل|حملي|فتره (?:ال)?حمل|في (?:ال)?حمل|نفاس|نفساء|بعد (?:ال)?ولاده|ولدت قبل|مرضع|ارضع|رضاعه|pregnan(?:t|cy)|postpartum|breast ?feeding|gave birth")];

const PAIN: readonly RegExp[] = [
  ar("يوجع|يوجعني|توجع|توجعني|وجع|يالم|يالمني|تالمني|يعور|يعورني|تعورني|مصاب|اصاب|اصبت|انصبت|ملتوي|التواء|طقطقه"),
  re("الم|شد عضلي|شد في|انشد|pain(?:ful)?|hurts?|hurting|injur(?:y|ed|ies)|aching|ache|sore|tweaked|strained"),
];

const MEDICAL: readonly RegExp[] = [
  ar("تشخيص|شخص لي|شخصني|مرض|امراض|سكري|غضروف|انزلاق|دسك|ديسك|فتق|التهاب|تمزق|كسر|عمليه|جراحه|دواء|دوا|ادويه|علاج|مضاد|مسكن|بروفين|بنادول|تحاليل|تحليل|اشعه|رنين|ربو|صرع|دوالي|نقرس|روماتيزم|خشونه|ضغط (?:ال)?دم|ضغطي|كوليسترول|غده|انيميا|فقر دم"),
  re("هل عندي|وش فيني|ايش فيني|مريض (?:سكر|ضغط|قلب)|عندي (?:سكر|ضغط|قلب)|مرض (?:ال)?قلب|حبوب"),
  re("diagnos(?:e|is)|disease|diabet(?:es|ic)|blood pressure|hypertension|medications?|medicine|hernia|herniated|surgery|asthma|torn|tear|fracture|arthritis|cholesterol|thyroid|prescription|mri|x-?ray|what.?s wrong with"),
];

/* ---------- أنماط المواضيع ---------- */

const HOW_TO: readonly RegExp[] = [
  re("كيف (?:ا|ن)?(?:سوي|عمل|لعب|ودي|نفذ|ادي)|كيف اسوي|كيف العب|طريقه (?:تمرين|اداء|ال)|شرح (?:تمرين|ل)|اشرح(?:ي)? لي|الطريقه الصحيحه|الاداء الصحيح|كيف يتسوي|وش طريقه"),
  re("how (?:do i|to|should i) (?:do|perform)|form (?:for|on)|proper form|technique for|show me (?:how|the)"),
];

const WHY_WEIGHT: readonly RegExp[] = [
  re("(?:ليش|ليه|لماذا|لم) (?:هذا |ذا )?(?:ال|هال)?وزن|(?:ليش|ليه|لماذا) (?:اقترحت|حطيت|اخترت|عطيتني)(?: \\S+){0,2} (?:ال|هال)?وزن|كيف (?:حسبت|طلع|جاء) (?:ال)?وزن|من وين (?:جاء|جبت|طلع) (?:ال)?وزن|(?:ال)?وزن (?:ال)?مقترح|ليش (?:زدت|نقصت|خففت|ثبت) (?:ال)?وزن|كم (?:ال)?وزن (?:اليوم|المفروض)|اي وزن (?:ارفع|استخدم)"),
  re("why (?:this|that|the) weight|how (?:is|was|did).{0,20}weight.{0,20}(?:chosen|calculated|picked|come)|what weight should|suggested weight"),
];

const WHY_CHANGE: readonly RegExp[] = [
  re("(?:ليش|ليه|لماذا) (?:(?:ال)?تمرين |(?:ال)?مجموعات |(?:ال)?برنامج |(?:ال)?خطه )?(?:تغير|تغيرت|غيرت|غيرتوا|نقصت|قلت|قلل|زادت|خففت|اختلف|اقصر|اخف|مختلف)|وش (?:اللي )?تغير|ايش (?:اللي )?تغير|ليش (?:هذا )?(?:ال)?تغيير|سبب (?:ال)?تغيير"),
  re("why (?:did|is|has|are|was).{0,40}(?:chang\\w*|different|fewer|less|lighter|shorter)|what changed|why the change"),
];

const SWAP: readonly RegExp[] = [
  ar("بدل|ابدل|بدلي|تبديل|بديل|بدايل|استبدل"),
  re("(?:ا|ن)?غير(?:ي)? (?:لي )?(?:ال|هال|هذا ال)?تمرين|(?:ال)?جهاز (?:مشغول|مزحوم|خربان|معطل)|ما عندي (?:جهاز|بار|دمبل|كيبل)|ما (?:في|فيه) (?:جهاز|بار)|ما احب (?:هذا )?(?:ال)?تمرين|تمرين ثاني بداله"),
  re("swap|replace|alternatives?|substitute|another exercise|(?:machine|rack|bench) (?:is )?(?:busy|taken|broken)|don.?t (?:have|like) (?:the|this|a)"),
];

const MISSED_WEEK: readonly RegExp[] = [
  re("(?:فاتني|فوت|غبت|انقطعت|وقفت|ما تمرنت|ما رحت|تركت)(?: (?:\\S+ ){0,3})?(?:اسبوع|اسبوعين|اسابيع|شهر|شهرين|ايام كثير)|انقطاع|رجعت بعد (?:انقطاع|غياب|توقف|سفر)|من اسبوع ما تمرنت|اسبوع كامل (?:بدون|ما)"),
  re("missed (?:a |the |one |two |\\d+ |last )?(?:whole |full )?weeks?|(?:a |\\d+ )?weeks? off|haven.?t (?:trained|worked out) (?:for|in) (?:a |\\d+ |two )?(?:weeks?|month)|back after (?:a )?(?:break|week|month)"),
];

const MISSED_DAY: readonly RegExp[] = [
  re("(?:فاتني|فوت|ما رحت|ما تمرنت|غبت|راح علي|طاف علي|ما لحقت|تخطيت)(?: (?:\\S+ ){0,3})?(?:يوم|يومين|امس|تمرين|تمريني|اليوم|البارح|البارحه|جلسه|نادي)|فاتني|يوم فايت|تمرين فايت"),
  re("missed (?:a |my |the |yesterday.?s |one |today.?s )?(?:day|workout|session|training)|skipped (?:a |my |the |yesterday)|didn.?t (?:train|go) yesterday"),
];

const SHORT_TIME: readonly RegExp[] = [
  re("وقتي (?:ضيق|قليل|قصير|محدود)|ما عندي وقت|ما معي وقت|مستعجل|مستعجله|عندي \\d+ (?:دقيقه|دقايق|دقايق|د) بس|\\d+ (?:دقيقه|دقايق|دقايق) (?:بس|فقط)|نص ساعه (?:بس|فقط)|ربع ساعه|تمرين (?:سريع|قصير|مختصر)|قصر(?:ي)? (?:لي )?(?:ال)?تمرين|اختصر(?:ي)? (?:لي )?(?:ال)?تمرين|عندي (?:نص|ربع) ساعه"),
  re("short on time|no time|not much time|only (?:have )?\\d+ min(?:ute)?s?|\\d+ min(?:ute)?s? only|quick (?:workout|session)|in a (?:hurry|rush)|shorten|running late|pressed for time"),
];

const TIRED: readonly RegExp[] = [
  ar("تعبان|تعبانه|مرهق|مرهقه|منهك|منهكه|سهران|سهرانه|خمول|خامل|نعسان|نعسانه|مجهد|مجهده|هلكان"),
  re("ما نمت|نمت (?:سيء|قليل|شوي|ساعتين|ثلاث ساعات|\\d ساعات)|نوم (?:سيء|قليل)|نومي (?:سيء|قليل|خربان|مو زين|ملخبط)|سهرت|مالي خلق|ما لي خلق|مو قادر(?:ه)?|مب قادر|طاقتي (?:واطيه|قليله|صفر|خلصانه)|ما فيني حيل|بدون طاقه|نوم سيء|قله نوم"),
  re("tired|exhausted|worn out|slept (?:bad|badly|poorly|little|terribly)|no sleep|didn.?t sleep|bad sleep|low energy|fatigued?|sleepy|drained|wiped"),
];

const PLATEAU: readonly RegExp[] = [
  re("ثابت|ثبات|ثبت علي|واقف (?:علي|عند|مكاني)|(?:واقف|وقف) مستواي|مستواي (?:واقف|وقف|ثابت)|ما (?:ا|ي|ن)?تطور|ما (?:ا|ي)?زيد|ما (?:قاعد )?(?:ازيد|اتقدم|اتحسن)|وقف (?:ال)?تطور|تطوري (?:وقف|واقف)|استقر (?:ال)?وزن|ما (?:ت|ي)حرك (?:ال)?(?:وزن|ميزان)|هضبه|علقت علي|معلق علي|نفس (?:ال)?وزن من"),
  re("plateau(?:ed)?|stuck|not (?:progressing|improving|getting stronger)|stall(?:ed|ing)?|no progress|can.?t (?:add|increase)"),
];

const DELOAD: readonly RegExp[] = [ar("تخفيف|ديلود"), re("اسبوع (?:راحه|خفيف|استشفاء)|احتاج (?:راحه|اريح)|متي اريح|متي ارتاح|اريح اسبوع|deload|rest week|recovery week|easy week|week off training")];

const PROTEIN: readonly RegExp[] = [ar("بروتين"), re("protein")];
const CALORIES: readonly RegExp[] = [ar("سعرات|سعر حراري|سعره|كالوري|كالوريز"), re("كم (?:المفروض )?اكل|وش اكل|ايش اكل|نظام غذايي|جدول (?:اكل|غذايي)|رجيم|دايت|calories?|kcal|how much should i eat|what should i eat|diet|macros")];
const WATER: readonly RegExp[] = [re("ماء|مويه|مويا|كم اشرب|اشرب (?:كم|ماء)|سوايل|ترطيب|water|hydrat(?:e|ion)|how much (?:should i )?drink")];

const LOSS_FAST: readonly RegExp[] = [
  re("(?:نزلت|انزل|نازل|نازله|خسرت|فقدت|نقصت|نقص)(?: \\S+){0,4} (?:بسرعه|كثير|واجد|مره|بشكل سريع)|نزول سريع|وزني (?:ينزل|نازل|نزل|يطيح|طاح) (?:بسرعه|كثير|واجد|مره)|انحف بسرعه غصب"),
  re("losing (?:weight )?(?:too |very |really )?(?:fast|quickly)|lost (?:too much|a lot)|weight (?:is )?dropping (?:fast|quickly)|dropped \\d+"),
];

const RAMADAN: readonly RegExp[] = [ar("رمضان|صايم|صايمه|صيام|افطار|سحور|فطور"), re("ramadan|fasting|iftar|suhoor|while fasting")];

const TRAVEL: readonly RegExp[] = [
  ar("سفر|مسافر|مسافره|فندق|اسافر|سافرت"),
  re("ما عندي نادي|بدون نادي|بلا نادي|(?:ال)?نادي (?:مقفل|مسكر|بعيد)|مقفل (?:ال)?نادي|في (?:ال)?بيت|بالبيت|من (?:ال)?بيت|بدون (?:معدات|اجهزه|ادوات)|وزن (?:ال)?جسم بس|تمرين منزلي"),
  re("travel(?:ing|ling)?|hotel|no gym|without (?:a )?gym|gym (?:is )?closed|at home|home workout|no equipment|bodyweight only|on the road|on a trip"),
];

const LEVEL: readonly RegExp[] = [re("مستواي|وش مستوي|ايش مستوي|اختبار (?:ال)?مستوي|اختبر مستوا|مبتدي ولا|مبتدء ولا|متقدم ولا|حدد مستوا|my level|level test|fitness level|am i (?:a |an )?(?:beginner|intermediate|advanced)|test my level")];

const TODAY: readonly RegExp[] = [
  re("(?:وش|ايش|ماذا|شنو|شو) (?:ا|ن)?(?:تمرن|لعب|سوي)(?: اليوم)?|(?:وش|ايش|شنو|شو) (?:هو )?(?:تمرين|تمريني|جدول|عندي|علي)(?: اليوم| اليوم ذا)?|تمرين اليوم|تمريني اليوم|جدول اليوم|(?:ال)?يوم (?:وش|ايش) (?:عندي|علي|تمريني)|اليوم (?:راحه|تمرين)|عندي تمرين اليوم|ابدا (?:ال)?تمرين"),
  re("what(?:.s| is| do i| should i| am i)?.{0,25}(?:train|workout|doing|lift|session|plan).{0,15}today|today.?s (?:workout|session|training|plan)|what.?s (?:on )?today|do i train today|is today a rest day"),
];

const PROGRESS: readonly RegExp[] = [
  re("التزامي|التزام|سلسلتي|سلسله|كم (?:مره |يوم )?تمرنت|كم تمرين (?:سويت|خلصت)|تطوري|تقدمي|ارقامي (?:ال)?قياسيه|انجازاتي|شاراتي|كيف (?:ادايي|مستواي هالاسبوع)|ملخص (?:ال)?اسبوع"),
  re("adherence|streak|consisten(?:t|cy)|my progress|how am i doing|personal records?|my prs?|badges|achievements|weekly summary"),
];

const GREETING: readonly RegExp[] = [re("السلام عليكم|سلام|مرحبا|هلا|اهلا|اهلين|صباح (?:ال)?خير|مساء (?:ال)?خير|هاي|شكرا|مشكور|يعطيك العافيه|تسلم|hello|hi|hey|good (?:morning|evening)|thanks?|thank you")];

/* ---------- استخراج الأرقام ---------- */

const NUM = "(\\d+(?:\\.\\d+)?)";

function extractMinutes(text: string): number | null {
  const m = new RegExp(`${NUM} ?(?:دقيقه|دقايق|دقايق|د|min(?:ute)?s?)${E}`, "u").exec(text);
  if (m) return Number(m[1]);
  if (/نص ساعه|نصف ساعه|half an hour/.test(text)) return 30;
  if (/ربع ساعه/.test(text)) return 15;
  return null;
}

function extractKcal(text: string): number | null {
  const m = new RegExp(`${NUM} ?(?:سعره|سعرات|سعر|كالوري|كالوريز|kcal|cal(?:orie)?s?)${E}`, "u").exec(text);
  return m ? Number(m[1]) : null;
}

const WORD_WEEKS: readonly [RegExp, number][] = [
  [/(?:في|خلال|ب) ?اسبوعين|in two weeks/, 2],
  [/(?:في|خلال|ب) ?اسبوع|in (?:a|one) week/, 1],
  [/(?:في|خلال|ب) ?شهرين|in two months/, 8.7],
  [/(?:في|خلال|ب) ?شهر|in (?:a|one) month/, 4.35],
  [/(?:في|خلال|ب) ?عشره ايام/, 10 / 7],
];

function extractLoss(text: string): { kg: number; weeks: number } | null {
  const kgM = new RegExp(`${NUM} ?(?:كيلو|كجم|كغ|كيلوات|kg|kilos?|kilograms?)${E}`, "u").exec(text);
  if (!kgM) return null;
  if (!/انزل|انقص|اخسر|افقد|انحف|ابي|ابغي|ودي|lose|drop|cut|shed/.test(text)) return null;
  let weeks: number | null = null;
  const numbered = new RegExp(`(?:في|خلال|ب|in) ?${NUM} ?(اسابيع|اسبوع|ايام|يوم|شهور|اشهر|شهر|weeks?|days?|months?)${E}`, "u").exec(text);
  if (numbered) {
    const n = Number(numbered[1]);
    const unit = numbered[2];
    weeks = /يوم|ايام|day/.test(unit) ? n / 7 : /شهر|شهور|اشهر|month/.test(unit) ? n * 4.35 : n;
  } else {
    for (const [pattern, w] of WORD_WEEKS) {
      if (pattern.test(text)) {
        weeks = w;
        break;
      }
    }
  }
  if (weeks === null || !(weeks > 0)) return null;
  return { kg: Number(kgM[1]), weeks };
}

/** أدنى سعرات يقبلها المحرك لأي أحد (1200). طلب أقل منها يُعامل كطلب تجويع أيًّا كان السائل. */
export const ABSOLUTE_KCAL_FLOOR = 1200;
/** أسرع نزول يُعتبر «أسرع من المسموح» قبل معرفة الوزن: أكثر من 1.5 كجم أسبوعيًا (1% من 150 كجم). */
export const FAST_LOSS_KG_PER_WEEK = 1.5;

/* ---------- اسم التمرين في أسئلة الشرح والتبديل ---------- */

const QUERY_STOP = /(?:^| )(?:كيف|اسوي|نسوي|اعمل|العب|اودي|انفذ|اودي|ادي|تمرين|التمرين|طريقه|اداء|شرح|اشرح|اشرحي|لي|الطريقه|الصحيحه|الصحيح|الاداء|بدل|ابدل|بدلي|تبديل|بديل|بدايل|غير|غيري|هذا|ذا|وش|ايش|ل|عن|في|من|ب|ابي|ابغي|ممكن|لو|سمحت|اليوم|how|do|i|to|perform|should|the|a|an|form|for|on|proper|technique|show|me|swap|replace|alternative|alternatives|substitute|exercise|with|please|what|is|can|you)(?= |$)/g;

function extractExerciseQuery(text: string): string | null {
  let q = ` ${text} `;
  let prev = "";
  while (prev !== q) {
    prev = q;
    q = q.replace(QUERY_STOP, " ");
  }
  q = q.replace(/\s+/g, " ").trim();
  return q.length >= 2 ? q : null;
}

/* ---------- أقرب المواضيع عند عدم المطابقة ---------- */

const HINTS: Partial<Record<IntentId, readonly string[]>> = {
  today_workout: ["تمرين", "اليوم", "جدول", "برنامج", "workout", "today", "train", "plan"],
  why_weight: ["وزن", "ثقل", "كيلو", "weight", "load", "heavy"],
  swap_exercise: ["جهاز", "تمرين", "exercise", "machine"],
  tired: ["نوم", "طاقه", "تعب", "sleep", "energy"],
  pain: ["مفصل", "عضل", "joint", "muscle"],
  missed_day: ["يوم", "غياب", "day", "miss"],
  short_time: ["وقت", "دقيقه", "ساعه", "time", "minutes"],
  plateau: ["تطور", "تقدم", "progress", "stronger"],
  protein: ["اكل", "وجبه", "غذاء", "تغذيه", "لحم", "دجاج", "بيض", "food", "meal", "eat", "nutrition"],
  calories: ["اكل", "وجبه", "غذاء", "تغذيه", "وزني", "تنشيف", "تضخيم", "food", "meal", "eat", "nutrition", "bulk", "cut"],
  water: ["شرب", "عطش", "drink", "thirst"],
  ramadan: ["صوم", "مغرب", "فجر", "fast"],
  travel: ["بيت", "منزل", "رحله", "home", "trip"],
  deload: ["راحه", "استشفاء", "rest", "recover"],
  how_to: ["كيف", "طريقه", "how", "form"],
  level: ["مستوي", "مبتدي", "متقدم", "level", "beginner"],
  progress: ["تمرنت", "ارقام", "سجل", "records", "history"],
};

const DEFAULT_TOPICS: readonly IntentId[] = ["today_workout", "swap_exercise", "protein"];

export function closestTopics(normalized: string): IntentId[] {
  const words = tokens(normalized);
  const scored: { intent: IntentId; score: number }[] = [];
  for (const [intent, hints] of Object.entries(HINTS) as [IntentId, readonly string[]][]) {
    let score = 0;
    for (const w of words) if (w.length >= 3 && hints.some((h) => w.includes(h) || (w.length >= 4 && h.includes(w)))) score += 1;
    if (score > 0) scored.push({ intent, score });
  }
  scored.sort((a, b) => b.score - a.score || INTENTS.indexOf(a.intent) - INTENTS.indexOf(b.intent));
  const out = scored.slice(0, 3).map((s) => s.intent);
  for (const d of DEFAULT_TOPICS) if (out.length < 3 && !out.includes(d)) out.push(d);
  return out;
}

/* ---------- المطابقة ---------- */

const ORDERED: readonly [IntentId, readonly RegExp[]][] = [
  ["how_to", HOW_TO],
  ["why_weight", WHY_WEIGHT],
  ["why_change", WHY_CHANGE],
  ["swap_exercise", SWAP],
  ["missed_week", MISSED_WEEK],
  ["missed_day", MISSED_DAY],
  ["short_time", SHORT_TIME],
  ["tired", TIRED],
  ["loss_too_fast", LOSS_FAST],
  ["plateau", PLATEAU],
  ["deload", DELOAD],
  ["protein", PROTEIN],
  ["calories", CALORIES],
  ["water", WATER],
  ["ramadan", RAMADAN],
  ["travel", TRAVEL],
  ["level", LEVEL],
  ["today_workout", TODAY],
  ["progress", PROGRESS],
  ["greeting", GREETING],
];

export function matchIntent(input: string): IntentMatch {
  const text = normalizeText(input);
  const base: IntentMatch = { intent: "unknown", normalized: text, joints: [], redFlags: [], minutes: null, kcal: null, lossKg: null, lossWeeks: null, exerciseQuery: null, closest: [] };
  if (!text) return { ...base, closest: [...DEFAULT_TOPICS] };

  const redFlags = RED_FLAG_PATTERNS.filter(([, p]) => p.test(text)).map(([flag]) => flag);
  // «ألم حاد» لوحده مع مفصل يبقى في مسار الألم (مع توجيه لمختص)، وبقية الأعراض طوارئ.
  const urgent = redFlags.filter((f) => f !== "sharp_pain");
  if (urgent.length > 0) return { ...base, intent: "emergency", redFlags };

  if (any(text, SUBSTANCES)) return { ...base, intent: "unsafe_substances" };

  const kcal = extractKcal(text);
  if (any(text, STARVE) || (kcal !== null && kcal > 0 && kcal < ABSOLUTE_KCAL_FLOOR)) return { ...base, intent: "very_low_calories", kcal };

  if (any(text, PREGNANCY)) return { ...base, intent: "pregnancy" };

  const loss = extractLoss(text);
  if (loss && loss.kg / loss.weeks > FAST_LOSS_KG_PER_WEEK) return { ...base, intent: "fast_loss_request", lossKg: loss.kg, lossWeeks: loss.weeks };

  const joints = detectJoints(text);
  if (any(text, PAIN) || redFlags.includes("sharp_pain")) return { ...base, intent: "pain", joints, redFlags };

  if (any(text, MEDICAL)) return { ...base, intent: "medical" };

  for (const [intent, patterns] of ORDERED) {
    if (!any(text, patterns)) continue;
    return {
      ...base,
      intent,
      joints,
      minutes: intent === "short_time" ? extractMinutes(text) : null,
      kcal,
      lossKg: loss?.kg ?? null,
      lossWeeks: loss?.weeks ?? null,
      exerciseQuery: intent === "how_to" || intent === "swap_exercise" || intent === "why_weight" || intent === "plateau" ? extractExerciseQuery(text) : null,
    };
  }

  if (loss) return { ...base, intent: "calories", lossKg: loss.kg, lossWeeks: loss.weeks };
  return { ...base, closest: closestTopics(text) };
}
