import type { ProgramSpec } from "./spec";
import { nt, tx } from "./text";

type Tip = ProgramSpec["tips"][number];

export const TIP_WARMUP: Tip = {
  title: nt("الإحماء", "Warm-up"),
  body: tx(
    "5 دقائق حركة خفيفة، ثم مجموعة أو مجموعتان خفيفتان من أول تمرين قبل وزن الشغل.",
    "5 دقائق حركة خفيفة، ثم مجموعة أو مجموعتان خفيفتان من أول تمرين قبل وزن الشغل.",
    "5 minutes of easy movement, then one or two light sets of the first exercise before your working weight.",
  ),
};

export const TIP_PROGRESSION: Tip = {
  title: nt("كيف تتدرج", "How to progress"),
  body: tx(
    "كل تمرين له مدى تكرارات. ابدأ من أسفل المدى، وإذا وصلت أعلاه في كل المجموعات بأداء نظيف زد أصغر وزن ممكن وارجع لأسفل المدى.",
    "كل تمرين له مدى تكرارات. ابدئي من أسفل المدى، وإذا وصلتِ أعلاه في كل المجموعات بأداء نظيف زيدي أصغر وزن ممكن وارجعي لأسفل المدى.",
    "Every exercise has a rep range. Start at the bottom; when you hit the top on every set with clean technique, add the smallest possible weight and go back to the bottom of the range.",
  ),
};

export const TIP_PROGRESSION_BODYWEIGHT: Tip = {
  title: nt("كيف تتدرج بدون أوزان", "How to progress without weights"),
  body: tx(
    "زد التكرارات إلى أعلى المدى، ثم بطّئ النزول (3 ثوانٍ)، ثم انتقل للنسخة الأصعب من التمرين (مثل الضغط العادي بدل ضغط الركبتين).",
    "زيدي التكرارات إلى أعلى المدى، ثم بطّئي النزول (3 ثوانٍ)، ثم انتقلي للنسخة الأصعب من التمرين (مثل الضغط العادي بدل ضغط الركبتين).",
    "Add reps up to the top of the range, then slow the lowering phase (3 seconds), then move to the harder version of the exercise (regular push-ups instead of knee push-ups).",
  ),
};

export const TIP_PAIN: Tip = {
  title: nt("الألم", "Pain"),
  body: tx(
    "تعب العضلة طبيعي. ألم حاد في مفصل، دوخة، أو ألم صدر: وقّف التمرين. إذا استمر الألم راجع مختصًا.",
    "تعب العضلة طبيعي. ألم حاد في مفصل، دوخة، أو ألم صدر: وقّفي التمرين. إذا استمر الألم راجعي مختصًا.",
    "Muscle fatigue is normal. Sharp joint pain, dizziness or chest pain: stop the session. If pain persists, see a professional.",
  ),
};

export const TIP_REST_DAYS: Tip = {
  title: nt("أيام الراحة", "Rest days"),
  body: tx(
    "العضلة تكبر في الراحة. نم كفاية، وامشِ في أيام الراحة إذا حبيت.",
    "العضلة تكبر في الراحة. نامي كفاية، وامشي في أيام الراحة إذا حبيتي.",
    "Muscle is built during rest. Sleep enough, and walk on rest days if you like.",
  ),
};

export const TIP_NOT_REVIEWED: Tip = {
  title: nt("من كتب هذا البرنامج", "Who wrote this program"),
  body: nt(
    "برنامج عام مبني على إرشادات تدريب منشورة، ولم يراجعه مدرب بشري. ليس بديلًا عن مدرب يشوف أداءك ولا عن رأي طبي.",
    "A general program based on published training guidelines. It has not been reviewed by a human coach, and it does not replace a coach who watches you train or medical advice.",
  ),
};

export const TIP_FAT_LOSS: Tip = {
  title: nt("عن نزول الدهون", "About fat loss"),
  body: tx(
    "التمرين يحافظ على عضلك ويرفع لياقتك، ونزول الدهون يجي أغلبه من الأكل. ما فيه تمرين ينزّل الدهون من منطقة محددة. لا تنزل بأكلك نزولًا حادًا.",
    "التمرين يحافظ على عضلكِ ويرفع لياقتكِ، ونزول الدهون يجي أغلبه من الأكل. ما فيه تمرين ينزّل الدهون من منطقة محددة. لا تنزلين بأكلكِ نزولًا حادًا.",
    "Training keeps your muscle and builds fitness; fat loss comes mostly from eating. No exercise removes fat from one specific area. Do not cut your food drastically.",
  ),
};

export const TIP_OPTIONAL_DAY: Tip = {
  title: nt("اليوم الاختياري", "The optional day"),
  body: tx(
    "آخر يوم في الأسبوع اختياري. إذا ما عندك وقت له، البرنامج كامل بدونه.",
    "آخر يوم في الأسبوع اختياري. إذا ما عندكِ وقت له، البرنامج كامل بدونه.",
    "The last day of the week is optional. If you have no time for it, the program is complete without it.",
  ),
};

export const BASE_TIPS: readonly Tip[] = [TIP_WARMUP, TIP_PROGRESSION, TIP_PAIN, TIP_REST_DAYS, TIP_NOT_REVIEWED];
