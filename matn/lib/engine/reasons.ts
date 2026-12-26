/**
 * كل نصوص المحرك: مفتاح → (عربي مذكر، عربي مؤنث، إنجليزي).
 * المحرك يرجع المفتاح والمتغيرات فقط؛ وكيل الواجهة يدمج هذه القائمة في lib/i18n.
 *
 * المتغيرات بين قوسين {name}. اصطلاحات:
 *  - ما ينتهي بـ W (مثل {deltaW}, {weightW}) وزن بالجرام → يُعرض بوحدة المستخدم عبر formatWeight.
 *  - {muscle}, {exerciseId}, {alternativeId}, {dayId}, {kind}, {index} معرّفات → تُحوَّل لأسماء عبر resolveVar
 *    ({index} = خانة اليوم في الأسبوع، السبت 0).
 */
import type { Reason } from "./types";

export interface ReasonTemplate {
  arM: string;
  arF: string;
  en: string;
}

const t = (arM: string, arF: string, en: string): ReasonTemplate => ({ arM, arF, en });
/** نص لا يتغير بين المذكر والمؤنث. */
const n = (ar: string, en: string): ReasonTemplate => ({ arM: ar, arF: ar, en });

export const REASONS = {
  "label.estimated": n("تقديري", "Estimated"),

  /* ----- التدرج ----- */
  "progression.first_session": t(
    "أول مرة لهذا التمرين: اختر وزن تقدر تكمّل به المدى ويبقى لك {rir} تكرارات في الخزان، ومنه نحدد وزن بدايتك.",
    "أول مرة لهذا التمرين: اختاري وزن تقدرين تكمّلين به المدى ويبقى لك {rir} تكرارات في الخزان، ومنه نحدد وزن بدايتك.",
    "First time on this exercise: pick a weight you can take through the range with {rir} reps in reserve. Your starting weight comes from it.",
  ),
  "progression.start_from_trial": t(
    "من جلسة التجربة: ابدأ بـ {weightW} على {min} تكرارات ويبقى لك {rir} في الخزان.",
    "من جلسة التجربة: ابدئي بـ {weightW} على {min} تكرارات ويبقى لك {rir} في الخزان.",
    "From your trial set: start at {weightW} for {min} reps with {rir} in reserve.",
  ),
  "progression.start_keep_trial": t(
    "كمّل بنفس وزن التجربة، والتدرج يضبطه من الجلسة الجاية.",
    "كمّلي بنفس وزن التجربة، والتدرج يضبطه من الجلسة الجاية.",
    "Keep your trial weight; progression will tune it from the next session.",
  ),
  "progression.increase": t(
    "كمّلت الحد الأعلى في كل المجموعات، زد {deltaW} وارجع لبداية المدى ({min} تكرارات).",
    "كمّلتي الحد الأعلى في كل المجموعات، زيدي {deltaW} وارجعي لبداية المدى ({min} تكرارات).",
    "You hit the top of the range on every set. Add {deltaW} and go back to the bottom of the range ({min} reps).",
  ),
  "progression.increase_dumbbell": t(
    "كمّلت الحد الأعلى في كل المجموعات، زد {deltaW} لكل يد وارجع لبداية المدى ({min} تكرارات).",
    "كمّلتي الحد الأعلى في كل المجموعات، زيدي {deltaW} لكل يد وارجعي لبداية المدى ({min} تكرارات).",
    "You hit the top of the range on every set. Add {deltaW} per hand and go back to the bottom of the range ({min} reps).",
  ),
  "progression.increase_big_jump": t(
    "كمّلت الحد الأعلى، والقفزة الجاية ({deltaW}) كبيرة على هذا الوزن: جرّبها، ولو نزلت تحت {min} تكرارات ارجع للوزن السابق وزد تكرار.",
    "كمّلتي الحد الأعلى، والقفزة الجاية ({deltaW}) كبيرة على هذا الوزن: جرّبيها، ولو نزلتي تحت {min} تكرارات ارجعي للوزن السابق وزيدي تكرار.",
    "You hit the top of the range, but the next jump ({deltaW}) is big for this weight. Try it; if you fall under {min} reps, go back and add a rep instead.",
  ),
  "progression.assisted_less": t(
    "كمّلت الحد الأعلى في كل المجموعات، نقّص المساعدة {deltaW} وارجع لبداية المدى ({min} تكرارات).",
    "كمّلتي الحد الأعلى في كل المجموعات، نقّصي المساعدة {deltaW} وارجعي لبداية المدى ({min} تكرارات).",
    "You hit the top of the range on every set. Take {deltaW} off the assistance and go back to the bottom of the range ({min} reps).",
  ),
  "progression.assisted_done": t(
    "وصلت {max} تكرارات بأقل مساعدة ممكنة. جاهز تنتقل للتمرين بوزن جسمك بدون مساعدة.",
    "وصلتي {max} تكرارات بأقل مساعدة ممكنة. جاهزة تنتقلين للتمرين بوزن جسمك بدون مساعدة.",
    "You reached {max} reps on the lowest assistance. You are ready for the unassisted version.",
  ),
  "progression.assisted_more": t(
    "أغلب المجموعات تحت {min} تكرارات، زد المساعدة {deltaW} عشان ترجع داخل المدى.",
    "أغلب المجموعات تحت {min} تكرارات، زيدي المساعدة {deltaW} عشان ترجعين داخل المدى.",
    "Most sets fell under {min} reps. Add {deltaW} of assistance to get back in the range.",
  ),
  "progression.max_load": t(
    "وصلت أعلى وزن متاح على {max} تكرارات. انتقل لنسخة أصعب من التمرين أو بطّئ النزول.",
    "وصلتي أعلى وزن متاح على {max} تكرارات. انتقلي لنسخة أصعب من التمرين أو بطّئي النزول.",
    "You reached the heaviest available load for {max} reps. Move to a harder variation or slow the lowering phase.",
  ),
  "progression.bodyweight_top": t(
    "كمّلت {max} تكرارات في كل المجموعات بوزن جسمك. انتقل للنسخة الأصعب أو أضف وزن.",
    "كمّلتي {max} تكرارات في كل المجموعات بوزن جسمك. انتقلي للنسخة الأصعب أو أضيفي وزن.",
    "You hit {max} reps on every set at bodyweight. Move to the harder variation or add load.",
  ),
  "progression.top_not_clean": t(
    "وصلت {max} تكرارات لكن قريب مرة من الفشل. عيد نفس الوزن إلى أن تكمّلها ويبقى لك {rir} في الخزان، بعدها نزيد.",
    "وصلتي {max} تكرارات لكن قريب مرة من الفشل. عيدي نفس الوزن إلى أن تكمّلينها ويبقى لك {rir} في الخزان، بعدها نزيد.",
    "You reached {max} reps but too close to failure. Repeat this weight until you get them with {rir} in reserve, then we add load.",
  ),
  "progression.add_reps": t(
    "خلك على نفس الوزن وحاول توصل {aim} تكرارات في كل مجموعة. الوزن يزيد لما تكمّل {max}.",
    "خليك على نفس الوزن وحاولي توصلين {aim} تكرارات في كل مجموعة. الوزن يزيد لما تكمّلين {max}.",
    "Stay at the same weight and aim for {aim} reps on every set. The load goes up once you reach {max}.",
  ),
  "progression.finish_sets": t(
    "سويت {done} من {sets} مجموعات المرة اللي فاتت. كمّل كل المجموعات بنفس الوزن أول.",
    "سويتي {done} من {sets} مجموعات المرة اللي فاتت. كمّلي كل المجموعات بنفس الوزن أول.",
    "You did {done} of {sets} sets last time. Finish all sets at the same weight first.",
  ),
  "progression.below_range": t(
    "أغلب المجموعات تحت {min} تكرارات، الوزن ثقيل شوي. نزّل {deltaW} وارجع داخل المدى.",
    "أغلب المجموعات تحت {min} تكرارات، الوزن ثقيل شوي. نزّلي {deltaW} وارجعي داخل المدى.",
    "Most sets fell under {min} reps, so the weight is a bit heavy. Drop {deltaW} and get back in the range.",
  ),
  "progression.below_range_no_load": t(
    "أغلب المجموعات تحت {min} تكرارات. جرّب النسخة الأسهل من التمرين أو خذ راحة أطول بين المجموعات.",
    "أغلب المجموعات تحت {min} تكرارات. جرّبي النسخة الأسهل من التمرين أو خذي راحة أطول بين المجموعات.",
    "Most sets fell under {min} reps. Try the easier variation or rest longer between sets.",
  ),
  "progression.amrap_beat": t(
    "أفضل مجموعة لك {reps} تكرار. حاول توصل {aim} اليوم.",
    "أفضل مجموعة لك {reps} تكرار. حاولي توصلين {aim} اليوم.",
    "Your best set was {reps} reps. Try for {aim} today.",
  ),
  "progression.time_increase": t(
    "كمّلت الوقت في كل المجموعات، زد {step} ثواني وخله {seconds} ثانية.",
    "كمّلتي الوقت في كل المجموعات، زيدي {step} ثواني وخليه {seconds} ثانية.",
    "You held the full time on every set. Add {step} seconds and make it {seconds} seconds.",
  ),
  "progression.time_hold": t(
    "خلك على {seconds} ثانية إلى أن تكمّلها في كل المجموعات.",
    "خليك على {seconds} ثانية إلى أن تكمّلينها في كل المجموعات.",
    "Stay at {seconds} seconds until you complete it on every set.",
  ),
  "progression.time_cap": t(
    "وصلت {seconds} ثانية في كل المجموعات. الأفضل تنتقل لنسخة أصعب بدل ما تطوّل الوقت.",
    "وصلتي {seconds} ثانية في كل المجموعات. الأفضل تنتقلين لنسخة أصعب بدل ما تطوّلين الوقت.",
    "You reached {seconds} seconds on every set. A harder variation is better than holding longer.",
  ),
  "progression.distance_increase": t(
    "كمّلت المسافة في كل المجموعات، خلها {meters} متر.",
    "كمّلتي المسافة في كل المجموعات، خليها {meters} متر.",
    "You covered the full distance on every set. Make it {meters} m.",
  ),
  "progression.distance_hold": t(
    "خلك على {meters} متر إلى أن تكمّلها في كل المجموعات.",
    "خليك على {meters} متر إلى أن تكمّلينها في كل المجموعات.",
    "Stay at {meters} m until you complete it on every set.",
  ),

  /* ----- المجموعة التالية ----- */
  "nextset.keep": t("كمّل بنفس الوزن.", "كمّلي بنفس الوزن.", "Keep the same weight."),
  "nextset.below_min": t(
    "سويت {reps} وهي أقل من {min}. نزّل لـ {weightW} في المجموعة الجاية.",
    "سويتي {reps} وهي أقل من {min}. نزّلي لـ {weightW} في المجموعة الجاية.",
    "You got {reps}, under {min}. Drop to {weightW} for the next set.",
  ),
  "nextset.below_min_no_load": t(
    "أقل من {min} تكرارات. خذ راحة أطول قبل المجموعة الجاية.",
    "أقل من {min} تكرارات. خذي راحة أطول قبل المجموعة الجاية.",
    "Under {min} reps. Take a longer rest before the next set.",
  ),
  "nextset.too_easy": t(
    "المجموعة كانت سهلة (باقي لك {rir} تكرارات). ارفع لـ {weightW} في الجاية.",
    "المجموعة كانت سهلة (باقي لك {rir} تكرارات). ارفعي لـ {weightW} في الجاية.",
    "That set was easy ({rir} reps left). Go up to {weightW} for the next one.",
  ),
  "nextset.too_hard": t(
    "وصلت قريب من الفشل عند {reps} تكرارات. نزّل لـ {weightW} عشان ما تطيح تحت {min}.",
    "وصلتي قريب من الفشل عند {reps} تكرارات. نزّلي لـ {weightW} عشان ما تطيحين تحت {min}.",
    "You were near failure at {reps} reps. Drop to {weightW} so you do not fall under {min}.",
  ),
  "nextset.assist_more": t(
    "سويت {reps} وهي قريبة من أو تحت {min}. زد المساعدة وخلها {weightW} في الجاية.",
    "سويتي {reps} وهي قريبة من أو تحت {min}. زيدي المساعدة وخليها {weightW} في الجاية.",
    "You got {reps}, at or under {min}. Raise the assistance to {weightW} for the next set.",
  ),
  "nextset.assist_less": t(
    "المجموعة كانت سهلة (باقي لك {rir} تكرارات). نقّص المساعدة وخلها {weightW}.",
    "المجموعة كانت سهلة (باقي لك {rir} تكرارات). نقّصي المساعدة وخليها {weightW}.",
    "That set was easy ({rir} reps left). Lower the assistance to {weightW}.",
  ),

  /* ----- هبوط الأداء ----- */
  "drop.hold": t(
    "أداؤك نزل {pct}% جلستين ورا بعض. ثبّت الوزن ولا تزيد هذا الأسبوع.",
    "أداؤك نزل {pct}% جلستين ورا بعض. ثبّتي الوزن ولا تزيدين هذا الأسبوع.",
    "Performance dropped {pct}% two sessions in a row. Hold the weight and do not add load this week.",
  ),
  "drop.reduce": t(
    "أداؤك نزل {pct}% جلستين ورا بعض. خفّف {cutPct}% وخل الوزن {weightW}، وارجع اطلع بهدوء.",
    "أداؤك نزل {pct}% جلستين ورا بعض. خفّفي {cutPct}% وخلي الوزن {weightW}، وارجعي اطلعي بهدوء.",
    "Performance dropped {pct}% two sessions in a row. Cut {cutPct}% to {weightW} and build back up.",
  ),
  "drop.assist_more": t(
    "أداؤك نزل {pct}% جلستين ورا بعض. زد المساعدة وخلها {weightW}، وارجع نقّصها بهدوء.",
    "أداؤك نزل {pct}% جلستين ورا بعض. زيدي المساعدة وخليها {weightW}، وارجعي نقّصيها بهدوء.",
    "Performance dropped {pct}% two sessions in a row. Raise the assistance to {weightW} and work back down.",
  ),
  "prompt.sleep_food": t(
    "كيف نومك وأكلك آخر كم يوم؟ قلة النوم أو الأكل أول سبب لنزول الأداء.",
    "كيف نومك وأكلك آخر كم يوم؟ قلة النوم أو الأكل أول سبب لنزول الأداء.",
    "How have your sleep and food been the last few days? Too little of either is the first cause of a drop.",
  ),

  /* ----- الحجم ----- */
  "volume.low": n(
    "{muscle}: {sets} مجموعة هذا الأسبوع، أقل من الحد الأدنى ({min}).",
    "{muscle}: {sets} sets this week, below the minimum ({min}).",
  ),
  "volume.high": n(
    "{muscle}: {sets} مجموعة هذا الأسبوع، فوق الحد الأعلى ({max}). الزيادة ما تفيد وتأخر الاستشفاء.",
    "{muscle}: {sets} sets this week, above the maximum ({max}). More does not help and slows recovery.",
  ),

  /* ----- الجاهزية ----- */
  "readiness.good": t("جاهزيتك ممتازة، كمّل التمرين كما هو.", "جاهزيتك ممتازة، كمّلي التمرين كما هو.", "You are ready. Train as planned."),
  "readiness.moderate": t(
    "جاهزيتك متوسطة: نقّصنا مجموعة من كل تمرين، وخل تكرار زيادة في الخزان. الوزن كما هو.",
    "جاهزيتك متوسطة: نقّصنا مجموعة من كل تمرين، وخلي تكرار زيادة في الخزان. الوزن كما هو.",
    "Moderate readiness: one set less per exercise and one extra rep in reserve. Weights stay the same.",
  ),
  "readiness.moderate_sore": t(
    "عضلاتك تعبانة من التمرين السابق: نقّصنا مجموعة من كل تمرين. لو الألم في عضلة اليوم، بدّل اليوم بيوم ثاني.",
    "عضلاتك تعبانة من التمرين السابق: نقّصنا مجموعة من كل تمرين. لو الألم في عضلة اليوم، بدّلي اليوم بيوم ثاني.",
    "Your muscles are still sore: one set less per exercise. If today's muscle is the sore one, swap today with another day.",
  ),
  "readiness.low": t(
    "جاهزيتك منخفضة اليوم: خفّفنا الوزن {pct}% ونقّصنا مجموعة من كل تمرين. المهم تتحرك.",
    "جاهزيتك منخفضة اليوم: خفّفنا الوزن {pct}% ونقّصنا مجموعة من كل تمرين. المهم تتحركين.",
    "Low readiness today: weights down {pct}% and one set less per exercise. Showing up is what counts.",
  ),
  "readiness.rest": t(
    "جسمك يحتاج راحة اليوم. الأفضل مشي خفيف أو تمارين مرونة، ولو تبي تتمرن خله خفيف (الوزن أقل {pct}%).",
    "جسمك يحتاج راحة اليوم. الأفضل مشي خفيف أو تمارين مرونة، ولو تبين تتمرنين خليه خفيف (الوزن أقل {pct}%).",
    "Your body needs rest today. A light walk or mobility is best; if you train, keep it light (weights down {pct}%).",
  ),

  /* ----- التخفيف ----- */
  "deload.max_weeks": t(
    "صار لك {weeks} أسابيع بدون أسبوع تخفيف. هذا الأسبوع خفيف: نصف المجموعات ووزن أقل 10%.",
    "صار لك {weeks} أسابيع بدون أسبوع تخفيف. هذا الأسبوع خفيف: نصف المجموعات ووزن أقل 10%.",
    "{weeks} weeks without a deload. This week is light: half the sets and 10% less weight.",
  ),
  "deload.early": t(
    "أداؤك وجاهزيتك نازلين أسبوعين ورا بعض. خذ أسبوع تخفيف الحين بدل ما تنتظر.",
    "أداؤك وجاهزيتك نازلين أسبوعين ورا بعض. خذي أسبوع تخفيف الحين بدل ما تنتظرين.",
    "Performance and readiness have both dropped two weeks running. Take a deload week now instead of waiting.",
  ),
  "deload.scheduled": t(
    "صار لك {weeks} أسابيع تدريب. وقت مناسب لأسبوع تخفيف، وأقصى تأجيل له الأسبوع الثامن.",
    "صار لك {weeks} أسابيع تدريب. وقت مناسب لأسبوع تخفيف، وأقصى تأجيل له الأسبوع الثامن.",
    "{weeks} weeks of training. A good time for a deload; week eight is the latest.",
  ),
  "deload.not_due": n("باقي {left} أسابيع على أسبوع التخفيف.", "{left} weeks until the next deload."),

  /* ----- الثبات ----- */
  "plateau.micro_load": t(
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: استخدم قفزات أصغر ({deltaW}) بدل القفزة العادية.",
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: استخدمي قفزات أصغر ({deltaW}) بدل القفزة العادية.",
    "Stalled for {weeks} weeks. One change: use smaller jumps ({deltaW}) instead of the standard one.",
  ),
  "plateau.add_set": t(
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: زد مجموعة وخلها {sets}.",
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: زيدي مجموعة وخليها {sets}.",
    "Stalled for {weeks} weeks. One change: add a set to make it {sets}.",
  ),
  "plateau.rep_range": t(
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: غيّر المدى إلى {min}–{max} تكرارات.",
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: غيّري المدى إلى {min}–{max} تكرارات.",
    "Stalled for {weeks} weeks. One change: switch the rep range to {min}–{max}.",
  ),
  "plateau.swap": t(
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: بدّله بـ {exerciseId} لنفس العضلة.",
    "التمرين ثابت {weeks} أسابيع. التغيير الوحيد: بدّليه بـ {exerciseId} لنفس العضلة.",
    "Stalled for {weeks} weeks. One change: swap it for {exerciseId} for the same muscle.",
  ),
  "plateau.exhausted": t(
    "التمرين ثابت وجربنا كل التغييرات. راجع نومك وأكلك، أو خذ أسبوع تخفيف.",
    "التمرين ثابت وجربنا كل التغييرات. راجعي نومك وأكلك، أو خذي أسبوع تخفيف.",
    "Still stalled after every change. Check your sleep and food, or take a deload week.",
  ),

  /* ----- الجدول ----- */
  "schedule.heavy_legs": n("يومين أرجل ثقيلة ورا بعض. خل بينهم يوم راحة أو يوم علوي.", "Two heavy leg days back to back. Put a rest or upper day between them."),
  "schedule.heavy_back": n("يومين ثقيلة على الظهر ورا بعض. أسفل الظهر يحتاج يوم بينهم.", "Two heavy back days in a row. Your lower back needs a day between them."),
  "schedule.heavy_push": n("يومين دفع ثقيل ورا بعض. الكتف يحتاج يوم بينهم.", "Two heavy push days in a row. Your shoulders need a day between them."),
  "schedule.same_muscle": n("{muscle} تتمرن يومين ورا بعض بدون راحة بينهم.", "{muscle} is trained two days in a row with no rest between."),
  "schedule.no_rest_day": n("الأسبوع كله بدون يوم راحة. خل يوم واحد على الأقل.", "No rest day in the whole week. Keep at least one."),
  "reschedule.nothing": n("ما فيه تمرين فايت في هذا اليوم.", "No workout was missed on that day."),
  "reschedule.use_rest_day": t(
    "فاتك {dayId}. نقلناه ليوم فاضي ({index}) وباقي الأسبوع مثل ما هو.",
    "فاتك {dayId}. نقلناه ليوم فاضي ({index}) وباقي الأسبوع مثل ما هو.",
    "You missed {dayId}. It moves to a free day ({index}) and the rest of the week stays as is.",
  ),
  "reschedule.shifted": n(
    "فاتك {dayId}. زحّفنا {count} أيام عشان تكمّل الأسبوع بنفس الترتيب وبأقل تعارض.",
    "You missed {dayId}. We shifted {count} days so the week keeps its order with the fewest clashes.",
  ),
  "reschedule.dropped": n(
    "ما بقي أيام تكفي هذا الأسبوع. أسقطنا {dayId} لأن عضلاته مغطاة في باقي الأيام، وما نحشر يومين في يوم.",
    "Not enough days left this week. We dropped {dayId} because its muscles are covered on other days; we do not cram two days into one.",
  ),

  /* ----- الإصابة ----- */
  "injury.not_diagnosis": n(
    "هذا ليس تشخيصًا. نحن فقط نبعد الحمل عن المفصل اللي يوجعك.",
    "This is not a diagnosis. We only keep load away from the joint that hurts.",
  ),
  "injury.swapped": n("بدّلنا {exerciseId} بـ {alternativeId} لأنه يحمّل المفصل المتأثر.", "Swapped {exerciseId} for {alternativeId} because it loads the affected joint."),
  "injury.removed": n("شلنا {exerciseId} اليوم: يحمّل المفصل المتأثر وما لقينا له بديل آمن.", "Removed {exerciseId} today: it loads the affected joint and there is no safe alternative."),
  "injury.see_specialist_if_persists": t(
    "لو استمر الألم أكثر من {days} أيام أو زاد، راجع طبيب أو أخصائي علاج طبيعي.",
    "لو استمر الألم أكثر من {days} أيام أو زاد، راجعي طبيب أو أخصائي علاج طبيعي.",
    "If the pain lasts more than {days} days or gets worse, see a doctor or physiotherapist.",
  ),
  "injury.see_specialist_now": t(
    "الألم مستمر أو شديد. راجع طبيب أو أخصائي علاج طبيعي قبل ما ترجع تحمّل هذا المفصل.",
    "الألم مستمر أو شديد. راجعي طبيب أو أخصائي علاج طبيعي قبل ما ترجعين تحمّلين هذا المفصل.",
    "The pain is persistent or severe. See a doctor or physiotherapist before loading this joint again.",
  ),

  /* ----- السلامة ----- */
  "safety.emergency": t(
    "أوقف التمرين فورًا واتصل بالطوارئ ({number}). لا تسوق بنفسك.",
    "أوقفي التمرين فورًا واتصلي بالطوارئ ({number}). لا تسوقين بنفسك.",
    "Stop now and call emergency services ({number}). Do not drive yourself.",
  ),
  "safety.chest_pain_stop": t(
    "أوقف التمرين واجلس. لو ما خف ألم الصدر خلال دقائق أو انتشر للذراع أو الفك، اتصل بالطوارئ ({number}). ولا ترجع للتمرين قبل ما تراجع طبيب.",
    "أوقفي التمرين واجلسي. لو ما خف ألم الصدر خلال دقائق أو انتشر للذراع أو الفك، اتصلي بالطوارئ ({number}). ولا ترجعين للتمرين قبل ما تراجعين طبيب.",
    "Stop and sit down. If the chest pain does not ease within minutes or spreads to the arm or jaw, call emergency services ({number}). See a doctor before training again.",
  ),
  "safety.stop_see_doctor": t(
    "أوقف تمرين اليوم. راجع طبيب قبل ما ترجع، ولو زادت الأعراض اتصل بالطوارئ.",
    "أوقفي تمرين اليوم. راجعي طبيب قبل ما ترجعين، ولو زادت الأعراض اتصلي بالطوارئ.",
    "Stop today's workout. See a doctor before you return, and call emergency services if it gets worse.",
  ),
  "safety.symptom.sharp_pain": n("ألم حاد مفاجئ ليس تعب عضلات عادي.", "Sudden sharp pain is not normal muscle fatigue."),
  "safety.symptom.chest_pain": n("ألم أو ضغط في الصدر مع المجهود علامة لا تتجاهل.", "Chest pain or pressure with effort must not be ignored."),
  "safety.symptom.dizziness": n("دوخة أو زغللة: اجلس واشرب ماء ولا تكمّل.", "Dizziness or blurred vision: sit, drink water and do not continue."),
  "safety.symptom.abnormal_breathlessness": n("ضيق نفس أكثر من المعتاد وما يرجع مع الراحة.", "Breathlessness beyond normal that does not settle with rest."),
  "safety.symptom.fainting": n("إغماء أو شبه إغماء يحتاج تقييم طبي فوري.", "Fainting or near-fainting needs immediate medical assessment."),
  "safety.no_substances": n(
    "المدرب ما يقترح أدوية ولا هرمونات ولا يجاوب عن جرعاتها. اسأل طبيبك.",
    "The coach does not suggest drugs or hormones or answer dosing questions. Ask your doctor.",
  ),
  "clearance.ok": n("ما فيه مانع من بناء البرنامج.", "Nothing prevents building a program."),
  "clearance.cleared": n("البرنامج مبني على أن عندك موافقة طبيبك. لو تغيّر شي راجعه.", "The program assumes you have your doctor's clearance. Check back with them if anything changes."),
  "clearance.pregnancy": n(
    "مبروك الحمل. نحتاج موافقة طبيبتك أو طبيبك قبل ما نبني لك برنامج.",
    "Congratulations on the pregnancy. We need your doctor's clearance before building a program.",
  ),
  "clearance.postpartum": n(
    "بعد الولادة نحتاج موافقة طبيبتك أو طبيبك قبل ما نبني لك برنامج.",
    "After childbirth we need your doctor's clearance before building a program.",
  ),
  "clearance.heart": t(
    "عندك حالة قلبية أو ألم صدر مع المجهود. راجع طبيبك وخذ موافقته قبل ما نبني لك برنامج.",
    "عندك حالة قلبية أو ألم صدر مع المجهود. راجعي طبيبك وخذي موافقته قبل ما نبني لك برنامج.",
    "You have a heart condition or chest pain with effort. Get your doctor's clearance before we build a program.",
  ),

  /* ----- التغذية ----- */
  "nutrition.deficit": n("عجز {deficit} سعرة في اليوم عن احتياجك التقديري.", "A {deficit} kcal daily deficit from your estimated needs."),
  "nutrition.floor": n(
    "ما ننزل تحت {floor} سعرة: هذا حد الأمان. النزول يصير أبطأ لكنه يحافظ على عضلك وصحتك.",
    "We do not go under {floor} kcal: that is the safety floor. Loss is slower but protects muscle and health.",
  ),
  "nutrition.rate_capped": n(
    "أسرع نزول نسمح به {pct}% من وزنك في الأسبوع. أسرع من كذا تخسر عضل.",
    "The fastest loss we allow is {pct}% of body weight per week. Faster costs muscle.",
  ),
  "nutrition.surplus": n("فائض {surplus} سعرة في اليوم يكفي للبناء بدون دهون زايدة.", "A {surplus} kcal daily surplus is enough to build without extra fat."),
  "nutrition.maintain": n("سعرات الثبات: نفس احتياجك التقديري.", "Maintenance calories: your estimated needs."),
  "nutrition.minor_no_deficit": n(
    "تحت 18 سنة ما نحسب عجز سعرات. الأفضل متابعة مع أخصائي تغذية.",
    "Under 18 we do not set a calorie deficit. Work with a dietitian instead.",
  ),
  "nutrition.pregnancy_no_deficit": n(
    "في الحمل والرضاعة ما نحسب عجز سعرات. تابعي مع طبيبتك.",
    "During pregnancy and breastfeeding we do not set a calorie deficit. Follow your doctor.",
  ),
  "nutrition.protein": n("البروتين من {min} إلى {max} جرام في اليوم.", "Protein: {min} to {max} g per day."),
  "nutrition.losing_too_fast": t(
    "وزنك ينزل {pct}% في الأسبوع، أسرع من 1%. زد أكلك شوي عشان ما تخسر عضل.",
    "وزنك ينزل {pct}% في الأسبوع، أسرع من 1%. زيدي أكلك شوي عشان ما تخسرين عضل.",
    "You are losing {pct}% per week, faster than 1%. Eat a little more to keep your muscle.",
  ),
  "nutrition.rate_ok": n("تغيّر وزنك {pct}% في الأسبوع، ضمن الحد الآمن.", "Your weight is changing {pct}% per week, within the safe limit."),

  /* ----- الأرقام القياسية ----- */
  "pr.weight": n("رقم جديد في الوزن: {weightW} × {reps}.", "New weight record: {weightW} × {reps}."),
  "pr.reps_at_weight": n("رقم جديد في التكرارات: {reps} على {weightW}.", "New rep record: {reps} at {weightW}."),
  "pr.e1rm": n("رقم جديد في الحد الأقصى التقديري: {weightW}.", "New estimated max: {weightW}."),
  "pr.volume": n("أعلى حجم لك في هذا التمرين في جلسة واحدة.", "Your highest single-session volume on this exercise."),
  "pr.reps": n("رقم جديد: {reps} تكرار.", "New record: {reps} reps."),
  "pr.duration": n("رقم جديد: {seconds} ثانية.", "New record: {seconds} seconds."),
  "pr.distance": n("رقم جديد: {meters} متر.", "New record: {meters} m."),

  /* ----- الإنجازات ----- */
  "achievement.first_workout": n("أول تمرين", "First workout"),
  "achievement.workouts_10": n("10 تمارين", "10 workouts"),
  "achievement.workouts_50": n("50 تمرين", "50 workouts"),
  "achievement.workouts_100": n("100 تمرين", "100 workouts"),
  "achievement.first_pr": n("أول رقم قياسي", "First personal record"),
  "achievement.prs_10": n("10 أرقام قياسية", "10 personal records"),
  "achievement.prs_50": n("50 رقم قياسي", "50 personal records"),
  "achievement.streak_4_weeks": n("4 أسابيع التزام", "4 weeks of consistency"),
  "achievement.streak_12_weeks": n("12 أسبوع التزام", "12 weeks of consistency"),
  "achievement.streak_26_weeks": n("نصف سنة التزام", "Half a year of consistency"),
  "achievement.streak_52_weeks": n("سنة التزام", "A year of consistency"),
  "achievement.first_fitness_test": n("أول اختبار لياقة", "First fitness test"),
  "achievement.fitness_test_improved": n("تحسّن في اختبار اللياقة", "Improved a fitness test"),

  /* ----- اختبارات اللياقة ----- */
  "test.first": n("أول نتيجة مسجلة. هذي نقطة بدايتك.", "First recorded result. This is your starting point."),
  "test.not_comparable": n("الوزن مختلف عن المرة السابقة، فما نقارن.", "The weight differs from last time, so there is no comparison."),
  "test.improved": t("تحسّنت {pct}% عن آخر اختبار.", "تحسّنتي {pct}% عن آخر اختبار.", "You improved {pct}% since the last test."),
  "test.same": n("نفس نتيجة آخر اختبار.", "Same result as the last test."),
  "test.worse": n("أقل {pct}% من آخر اختبار. يوم واحد ما يحكم، نعيده بعد 4 أسابيع.", "{pct}% below the last test. One day does not decide it; we retest in 4 weeks."),

  /* ----- المستوى ----- */
  "level.formula.strength": n(
    "القوة = متوسط نقاط الرفعات المتاحة. نقاط كل رفعة من نسبة الحد الأقصى التقديري إلى وزن جسمك: 50 عند معيار المتوسط و100 عند معيار المتقدم.",
    "Strength = average of your available lifts. Each lift is scored from estimated max ÷ body weight: 50 at the intermediate standard, 100 at the advanced one.",
  ),
  "level.formula.fitness": n(
    "اللياقة = متوسط نقاط اختباراتك (جري 3 كم، تجديف 1000 م، مشي 6 دقائق): 50 عند معيار المتوسط و100 عند معيار المتقدم.",
    "Fitness = average of your tests (3 km run, 1000 m row, 6-minute walk): 50 at the intermediate standard, 100 at the advanced one.",
  ),
  "level.formula.consistency": n(
    "الالتزام = 70% نسبة حضورك آخر 12 أسبوع + 30% سلسلة الأسابيع (بسقف 12).",
    "Consistency = 70% attendance over the last 12 weeks + 30% weekly streak (capped at 12).",
  ),
  "level.formula.performance": n(
    "الأداء = 50% نسبة المجموعات داخل مدى التكرارات + 50% نسبة المجموعات اللي التكرارات المتبقية فيها قريبة من الهدف.",
    "Performance = 50% share of sets inside the rep range + 50% share of sets with reps-in-reserve near the target.",
  ),
  "level.item.squat": n("سكوات ÷ وزن الجسم", "Squat ÷ body weight"),
  "level.item.bench": n("بنش ÷ وزن الجسم", "Bench press ÷ body weight"),
  "level.item.deadlift": n("ديدلفت ÷ وزن الجسم", "Deadlift ÷ body weight"),
  "level.item.ohp": n("ضغط كتف واقف ÷ وزن الجسم", "Overhead press ÷ body weight"),
  "level.item.run_3km": n("جري 3 كم", "3 km run"),
  "level.item.row_1000m": n("تجديف 1000 م", "1000 m row"),
  "level.item.walk_6min": n("مشي سريع 6 دقائق", "6-minute brisk walk"),
  "level.item.adherence": n("نسبة الحضور", "Attendance"),
  "level.item.streak": n("سلسلة الأسابيع", "Weekly streak"),
  "level.item.in_range": n("مجموعات داخل المدى", "Sets inside the range"),
  "level.item.rir_on_target": n("مجموعات قريبة من الهدف", "Sets near the target effort"),
  "level.strength.beginner": n("القوة: مبتدئ ({score} من 100).", "Strength: beginner ({score} of 100)."),
  "level.strength.intermediate": n("القوة: متوسط ({score} من 100).", "Strength: intermediate ({score} of 100)."),
  "level.strength.advanced": n("القوة: متقدم ({score} من 100).", "Strength: advanced ({score} of 100)."),
  "level.strength.no_data": t(
    "نحتاج وزن جسمك ومجموعة واحدة على الأقل (10 تكرارات أو أقل) في سكوات أو بنش أو ديدلفت أو ضغط كتف.",
    "نحتاج وزن جسمك ومجموعة واحدة على الأقل (10 تكرارات أو أقل) في سكوات أو بنش أو ديدلفت أو ضغط كتف.",
    "We need your body weight and at least one set of 10 reps or fewer on squat, bench, deadlift or overhead press.",
  ),
  "level.fitness.beginner": n("اللياقة: مبتدئ ({score} من 100).", "Fitness: beginner ({score} of 100)."),
  "level.fitness.intermediate": n("اللياقة: متوسط ({score} من 100).", "Fitness: intermediate ({score} of 100)."),
  "level.fitness.advanced": n("اللياقة: متقدم ({score} من 100).", "Fitness: advanced ({score} of 100)."),
  "level.fitness.no_data": t(
    "سوّ اختبار لياقة واحد على الأقل عشان نحسب هذا الجزء.",
    "سوّي اختبار لياقة واحد على الأقل عشان نحسب هذا الجزء.",
    "Do at least one fitness test so we can calculate this part.",
  ),
  "level.consistency.beginner": n("الالتزام: مبتدئ ({score} من 100).", "Consistency: beginner ({score} of 100)."),
  "level.consistency.intermediate": n("الالتزام: متوسط ({score} من 100).", "Consistency: intermediate ({score} of 100)."),
  "level.consistency.advanced": n("الالتزام: متقدم ({score} من 100).", "Consistency: advanced ({score} of 100)."),
  "level.consistency.no_data": n("نحتاج {weeks} أسابيع على الأقل عشان نحسب الالتزام.", "We need at least {weeks} weeks to calculate consistency."),
  "level.performance.beginner": n("الأداء: مبتدئ ({score} من 100).", "Performance: beginner ({score} of 100)."),
  "level.performance.intermediate": n("الأداء: متوسط ({score} من 100).", "Performance: intermediate ({score} of 100)."),
  "level.performance.advanced": n("الأداء: متقدم ({score} من 100).", "Performance: advanced ({score} of 100)."),
  "level.performance.no_data": n("نحتاج {sets} مجموعة مسجلة على الأقل عشان نحسب الأداء.", "We need at least {sets} logged sets to calculate performance."),
  "leveltest.incomplete": t(
    "سويت {done} اختبارات. نحتاج 3 على الأقل عشان نحدد نقطة البداية.",
    "سويتي {done} اختبارات. نحتاج 3 على الأقل عشان نحدد نقطة البداية.",
    "You did {done} tests. We need at least 3 to set a starting point.",
  ),
  "leveltest.beginner": n("نقطة بدايتك: مبتدئ ({points} من {max}). نبدأ بحجم خفيف ونبني.", "Starting point: beginner ({points} of {max}). We start light and build."),
  "leveltest.intermediate": n("نقطة بدايتك: متوسط ({points} من {max}).", "Starting point: intermediate ({points} of {max})."),
  "leveltest.advanced": n("نقطة بدايتك: متقدم ({points} من {max}).", "Starting point: advanced ({points} of {max})."),

  /* ----- التقارير ----- */
  "report.focus.attendance": t(
    "أهم شي الأسبوع الجاي: الحضور. حضرت {done} من {planned}. ثبّت أيامك قبل أي شي ثاني.",
    "أهم شي الأسبوع الجاي: الحضور. حضرتي {done} من {planned}. ثبّتي أيامك قبل أي شي ثاني.",
    "Most important next week: showing up. You did {done} of {planned}. Lock in your days before anything else.",
  ),
  "report.focus.recovery": t(
    "أهم شي الأسبوع الجاي: الاستشفاء. نزل أداؤك في {count} تمارين. نام أكثر وكُل كفايتك قبل ما تزيد أوزان.",
    "أهم شي الأسبوع الجاي: الاستشفاء. نزل أداؤك في {count} تمارين. نامي أكثر وكُلي كفايتك قبل ما تزيدين أوزان.",
    "Most important next week: recovery. Performance fell on {count} exercises. Sleep and eat enough before adding load.",
  ),
  "report.focus.volume_low": t(
    "أهم شي الأسبوع الجاي: {muscle}. سويت لها {sets} مجموعة والحد الأدنى {min}. زد لها مجموعات.",
    "أهم شي الأسبوع الجاي: {muscle}. سويتي لها {sets} مجموعة والحد الأدنى {min}. زيدي لها مجموعات.",
    "Most important next week: {muscle}. You did {sets} sets and the minimum is {min}. Add sets for it.",
  ),
  "report.focus.plateau": t(
    "أهم شي الأسبوع الجاي: {exerciseId} ثابت من 3 أسابيع. طبّق التغيير المقترح له.",
    "أهم شي الأسبوع الجاي: {exerciseId} ثابت من 3 أسابيع. طبّقي التغيير المقترح له.",
    "Most important next week: {exerciseId} has stalled for 3 weeks. Apply the suggested change.",
  ),
  "report.focus.volume_high": t(
    "أهم شي الأسبوع الجاي: خفّف على {muscle}. {sets} مجموعة فوق الحد الأعلى ({max}).",
    "أهم شي الأسبوع الجاي: خفّفي على {muscle}. {sets} مجموعة فوق الحد الأعلى ({max}).",
    "Most important next week: ease off {muscle}. {sets} sets is above the maximum ({max}).",
  ),
  "report.focus.keep_going": t(
    "أهم شي الأسبوع الجاي: كمّل على نفس الخط، وزد تكرار أو أصغر قفزة وزن في كل تمرين.",
    "أهم شي الأسبوع الجاي: كمّلي على نفس الخط، وزيدي تكرار أو أصغر قفزة وزن في كل تمرين.",
    "Most important next week: stay the course and add a rep or the smallest jump on each exercise.",
  ),
  "report.month.empty": n("ما فيه تمارين مسجلة هذا الشهر.", "No workouts logged this month."),
  "report.month.best_improvement": n("أفضل تحسّن هذا الشهر: {exerciseId} (+{pct}%).", "Best improvement this month: {exerciseId} (+{pct}%)."),
  "report.month.prs": n("{count} أرقام قياسية هذا الشهر.", "{count} personal records this month."),
  "report.month.sessions": n("{done} تمرين هذا الشهر.", "{done} workouts this month."),

  /* ----- الإحماء ----- */
  "warmup.pulse.gym": n("مشي سريع أو دراجة أو تجديف خفيف", "Brisk walk, bike or easy row"),
  "warmup.pulse.no_equipment": n("مشي سريع في المكان أو قفز خفيف", "Brisk marching in place or light jumping jacks"),
  "warmup.mobility.shoulder": n("دوائر الكتف للأمام والخلف", "Shoulder circles, forward and back"),
  "warmup.mobility.elbow": n("ثني ومد الكوع بدون وزن", "Unloaded elbow bends and extensions"),
  "warmup.mobility.wrist": n("دوائر الرسغ", "Wrist circles"),
  "warmup.mobility.neck": n("إمالة الرقبة يمين ويسار بهدوء", "Gentle neck tilts side to side"),
  "warmup.mobility.upper_back": n("لف الجذع العلوي (قطة وجمل)", "Upper-back rotations (cat-camel)"),
  "warmup.mobility.lower_back": n("إمالة الحوض وقطة وجمل", "Pelvic tilts and cat-camel"),
  "warmup.mobility.hip": n("دوائر الورك وفتح الورك", "Hip circles and hip openers"),
  "warmup.mobility.knee": n("سكوات بوزن الجسم لنصف المدى", "Half-range bodyweight squats"),
  "warmup.mobility.ankle": n("دوائر الكاحل ودفع الركبة للأمام", "Ankle circles and knee-to-wall rocks"),
  "warmup.mobility.pain_free": n("حركة خفيفة في المدى اللي ما يوجع فقط", "Gentle movement only in the pain-free range"),
  "warmup.activation.push": n("ضغط خفيف وسحب المطاط للخلف", "Easy push-ups and band pull-aparts"),
  "warmup.activation.pull": n("سحب المطاط وتعليق الكتف", "Band rows and scapular hangs"),
  "warmup.activation.legs": n("جسر المؤخرة وسكوات بوزن الجسم", "Glute bridges and bodyweight squats"),
  "warmup.activation.core": n("الحشرة الميتة وطائر وكلب", "Dead bugs and bird-dogs"),

  /* ----- رمضان والسفر ----- */
  "ramadan.before_iftar": t(
    "قبل الإفطار وأنت صايم: الوزن أقل {pct}% ومجموعة أقل، والجلسة ما تتعدى {minutes} دقيقة وتخلص قريب من الأذان.",
    "قبل الإفطار وأنتي صايمة: الوزن أقل {pct}% ومجموعة أقل، والجلسة ما تتعدى {minutes} دقيقة وتخلص قريب من الأذان.",
    "Before iftar while fasting: {pct}% less weight and one set less, no longer than {minutes} minutes, ending close to iftar.",
  ),
  "ramadan.after_iftar": t(
    "بعد الإفطار بساعتين: تمرن عادي بنفس أوزانك، والجلسة ما تتعدى {minutes} دقيقة. اشرب ماء كفاية.",
    "بعد الإفطار بساعتين: تمرني عادي بنفس أوزانك، والجلسة ما تتعدى {minutes} دقيقة. اشربي ماء كفاية.",
    "Two hours after iftar: train as normal at your usual weights, no longer than {minutes} minutes. Drink enough water.",
  ),
  "ramadan.before_suhoor": t(
    "قبل السحور: نفس أوزانك، والجلسة ما تتعدى {minutes} دقيقة عشان يبقى وقت للسحور والنوم.",
    "قبل السحور: نفس أوزانك، والجلسة ما تتعدى {minutes} دقيقة عشان يبقى وقت للسحور والنوم.",
    "Before suhoor: your usual weights, no longer than {minutes} minutes so there is time to eat and sleep.",
  ),
  "travel.session": n(
    "تمرين سفر {minutes} دقيقة بوزن الجسم: {count} تمارين × {rounds} جولات، 40 ثانية شغل و20 راحة.",
    "A {minutes}-minute bodyweight travel workout: {count} exercises × {rounds} rounds, 40 seconds on and 20 off.",
  ),

  /* ----- بناء البرنامج ----- */
  "builder.no_exercises": n(
    "ما لقينا تمارين كافية تناسب معداتك وإصاباتك. جرّب تضيف معدات أو تشيل تمارين من قائمة «ما أحبها».",
    "Not enough exercises match your equipment and injuries. Add equipment or remove items from your disliked list.",
  ),
  "builder.no_muscles": t("اختر عضلة واحدة على الأقل.", "اختاري عضلة واحدة على الأقل.", "Pick at least one muscle."),
  "builder.muscle_unavailable": n("ما لقينا تمرين متاح لـ {muscle} بمعداتك الحالية.", "No available exercise for {muscle} with your current equipment."),
  "builder.days_clamped": n("عدد الأيام انضبط على {days} (المسموح من 2 إلى 6).", "Days per week adjusted to {days} (allowed: 2 to 6)."),
  "builder.minutes_clamped": n("مدة الجلسة انضبطت على {minutes} دقيقة.", "Session length adjusted to {minutes} minutes."),
  "builder.volume_gaps": n(
    "{count} عضلات تحت {min} مجموعات أسبوعيًا بسبب الوقت أو عدد الأيام. تقدر تزيد يوم أو تطوّل الجلسة.",
    "{count} muscles are under {min} weekly sets because of time or training days. Add a day or lengthen the session.",
  ),
  "builder.injury_note": n(
    "استبعدنا التمارين اللي تحمّل المفاصل المتأثرة. هذا ليس تشخيصًا، ولو استمر الألم راجع مختص.",
    "We excluded exercises that load the affected joints. This is not a diagnosis; see a specialist if pain persists.",
  ),
} as const satisfies Record<string, ReasonTemplate>;

export type ReasonKey = keyof typeof REASONS;
export type ReasonVariant = "arM" | "arF" | "en";

export const REASON_KEYS = Object.keys(REASONS) as ReasonKey[];

export interface FormatOptions {
  /** يعرض الوزن بوحدة المستخدم وأرقامه. الافتراضي كيلو بأرقام لاتينية. */
  formatWeight?: (grams: number, variant: ReasonVariant) => string;
  /** يحوّل المعرّفات (عضلة، تمرين، يوم...) لأسماء. يرجع undefined لترك القيمة كما هي. */
  resolveVar?: (name: string, value: string | number, variant: ReasonVariant) => string | undefined;
}

function defaultWeight(grams: number, variant: ReasonVariant): string {
  const kg = Math.round(grams / 10) / 100;
  return `${kg} ${variant === "en" ? "kg" : "كجم"}`;
}

/** يملأ القالب. أي متغير ناقص يبقى كما هو بين قوسين ليظهر الخطأ في الاختبارات. */
export function formatReason(reason: Reason, variant: ReasonVariant, opts: FormatOptions = {}): string {
  const template: ReasonTemplate = REASONS[reason.key];
  const vars = reason.vars ?? {};
  return template[variant].replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars[name];
    if (value === undefined) return whole;
    if (name.endsWith("W") && typeof value === "number") return (opts.formatWeight ?? defaultWeight)(value, variant);
    return opts.resolveVar?.(name, value, variant) ?? String(value);
  });
}
