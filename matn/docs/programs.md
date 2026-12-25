# البرامج

الكود في `lib/programs`، والأنواع في `lib/domain/types.ts`، والاختبارات في `tests/unit/programs-*.test.ts`.

## 1. الواجهة العامة

كلها من `@/lib/programs`، دوال صافية لا تقرأ الساعة ولا القاعدة.

| الدالة | ماذا ترجع |
|---|---|
| `getBuiltinPrograms()` | البرامج المضمّنة (برنامج المالك حاليًا). النتيجة مخزّنة ومجمّدة، فلا تعدّلها؛ انسخ قبل التعديل. |
| `getProgram(id)` | برنامج بمعرّفه أو `undefined`. معرّف برنامج المالك `OWNER_PROGRAM_ID` = `owner-16w`. |
| `currentWeek(startDate, today, totalWeeks = 16)` | `{ status, week, dayIndex, daysSinceStart, totalWeeks }`. `status`: `not_started` أو `active` أو `finished`. `week` محصور بين 1 وآخر أسبوع دائمًا. |
| `weekPlan(program, weekNumber, startDate, customOrder?)` | 7 خانات بتواريخها، كل خانة يوم محلول أو راحة، مع المرحلة وهدف الخطوات واختبارات الأسبوع. |
| `resolveDay(program, dayId, weekNumber)` | وصفة اليوم الفعلية في ذلك الأسبوع (`ResolvedDay`) أو `null`. |
| `interpretations` / `interpretationsFor(programId)` | قائمة «كيف فسّرنا برنامجك». |
| `ownerProgram(raw, links)` | المحوّل نفسه: الملف الخام ← `Program`. |
| `parseRawProgram(raw)` | التحقق من الملف الخام بمخطط `zod` صارم. يرمي `ProgramFileError` وفيه `issues` بمسار كل حقل. |

التدفق في شاشة اليوم:

```ts
const program = getProgram(OWNER_PROGRAM_ID)!;
const now = currentWeek(startedOn, todayLocal, program.weeks);
const plan = weekPlan(program, now.week, startedOn, userProgram.weekOrder);
const today = plan.days[now.dayIndex]; // today.day === null يعني راحة
```

### ما في `ResolvedDay`

كل حقول `ProgramDay` ومعها: `week`، `phase` (فيها النص الحرفي `itemsText`)، `isDeload`، `loadFactor`، `stepsPerDay`، `tests`، و`inactiveItems` (بنود لم يبدأ أسبوعها بعد).

- `ResolvedBlock`: `rounds` الفعلية، `baseRounds` كما في الملف، `roundsAlternative`، `effort`، `focusTime`.
- `ResolvedItem`: `sets` الفعلية، `baseSets`، `rir` و`rirRange`، `noFailure`، `lastSetNearFailure`، `aerobic`، `availableVariants`.

النص الحرفي (`source`، `cue`، `name`) لا يتغير مع الأسبوع.

### لماذا الحل هنا وليس في المحرك

`lib/engine/phases.ts` يعرف ثلاث معاملات للمرحلة: `setsDelta` و`rirTarget` و`deload`. برنامج المالك يحتاج جولات مختلفة لكل بلوك، وهدف تكرارات احتياطية يتغير داخل المرحلة، وجدولًا لليوم الهوائي. لذلك:

- البرنامج الذي تحمل مراحله `rules` يُحَل في `lib/programs/resolve.ts`.
- البرنامج بلا `rules` (المبني بالمحرك) يمر على `resolveDay` في المحرك كما هو، ويرجع بنفس شكل `ResolvedDay`.
- المحرك لم يتغير. **لا تستدعِ `resolveDay` من `lib/engine` على برنامج المالك**: سيخفض الأوزان 10% ويضع الدائرة 3 جولات في أسبوع التخفيف بدل 2.

## 2. الشكل الداخلي

الأنواع كلها في `lib/domain/types.ts`. الحقول الجديدة اختيارية، فالبرامج المبنية بالمحرك لم تتأثر.

**`Target`**: المدى صار ممكنًا في الوقت والمسافة، ومعه «لكل جهة».

```ts
{ kind: "reps"; min; max; perSide? }
{ kind: "time"; seconds; maxSeconds?; perSide?; approx? }
{ kind: "distance"; meters; maxMeters?; perSide? }
{ kind: "amrap" }
```

`seconds` و`meters` هما الحد الأدنى. `perSide`: `side` (لكل جهة)، `leg` (لكل رجل)، `hand` (لكل يد).

**`ProgramItem`** (حقول مضافة): `name`، `cue`، `kind` و`kindLabel`، `setUnit` (`sets` أو `rounds` أو `times`)، `restRangeSec`، `warmupSets`، `primaryMuscles` و`secondaryMuscles`، `alternatives`، `variants`، `supersetNote`، `fromWeek`، و`source` (النصوص الحرفية للهدف والراحة والتسميات).

**`ProgramBlock`** (حقول مضافة): `restBetweenRoundsRangeSec`، `recordTotalTime`، `note`.

**`ProgramDay`** (حقول مضافة): `order`، `shortName`، `durationText` و`estMinutesRange`، `intro`، `coachNote`، `mobility`، و`sections` (مجموعات العرض مثل «الصدر والظهر»، كل واحدة تضم بلوكًا أو أكثر).

**`ProgramPhase`** (حقول مضافة): `weeksText`، `itemsText` (البنود حرفيًا)، `nutritionNotes`، و`rules` (`PhaseRules`).

**`Program`** (حقول مضافة): `defaultWeekBase`، `tips`، `muscles`، `interpretations`، `sourceLanguage`، `sourceSchemaVersion`.

## 3. كيف يتحول ملف المالك

الملف `data/programs/program.json` للقراءة فقط. جدول «أين ذهب كل حقل» في `lib/programs/coverage.ts` (`mappedRawPaths`)، و`intentionallyUnmapped` فارغة: لا حقل مهمل.

### المعرّفات

| الشيء | المعرّف | مثال |
|---|---|---|
| اليوم | `key` من الملف | `u1` |
| البند | `<اليوم>.<معرّف التمرين>` | `u1.chest-press-machine` |
| بلوك عادي | `<اليوم>.g<رقم المجموعة>` | `u1.g1` |
| سوبر ست | `<اليوم>.ss.<أول تمرين>` | `u1.ss.cable-triceps-pushdown-rope` |
| فترات | `<اليوم>.iv.<التمرين>` | `l1.iv.skierg-intervals` |
| الدائرة | `<اليوم>.circuit` | `fn.circuit` |

التمرين نفسه قد يظهر في يومين (3 تمارين كذلك)، لذلك معرّف البند يبدأ باليوم. `SetLog.itemId` يشير إلى معرّف البند.

### البلوكات

داخل كل مجموعة في الملف:

1. مجموعة كل تمارينها تُعدّ بالجولات وبلا راحة بينها ← بلوك `circuit` واحد. الراحة بين الجولات تُقرأ من ملاحظة المجموعة («ارتاح 2 إلى 3 دقائق» = 120 إلى 180 ث)، و`recordTotalTime = true`.
2. تمرين عليه `supersetNoteAr` ← بلوك `superset` مع التمرين الذي بعده.
3. تمرين لياقة يُعدّ بالجولات أو المرات ومعه راحة ← بلوك `interval` ببند واحد. `workSec` موجود إذا كان الهدف وقتًا.
4. الباقي يُجمع في بلوك `straight`.

### الأرقام

| النص | النتيجة |
|---|---|
| `6-8` تكرار | `reps 6–8` |
| `8` لكل جهة | `reps 8–8, perSide: side` |
| `30-45` ثانية لكل جهة | `time 30–45 ث, perSide: side` |
| `20-25` دقيقة | `time 1200–1500 ث` |
| `30` دقيقة تقريبًا | `time 1800 ث, approx` |
| `250` متر قوي | `distance 250 م` (كلمة الشدة تبقى في النص الحرفي) |
| `30` متر لكل يد | `distance 30 م, perSide: hand` |
| راحة `2-3 د` | `restSec 120` و`restRangeSec 120–180` |
| راحة `60 ث` | `restSec 60` |
| راحة `null` | `restSec 0` |

أي نص لا يفهمه المحلّل يرمي خطأ بمسار التمرين. لا تخمين.

### العضلات

`fdelt ← front_delts`، `sdelt ← side_delts`، `rdelt ← rear_delts`، `midback ← upper_back`، `lowback ← lower_back`، `hams ← hamstrings`. الباقي متطابق. المعرّف الأصلي محفوظ في `program.muscles[].sourceId`.

### البدائل وخيار البار

- البديل: الاسم حرفيًا من الملف، ومعرّف المكتبة من `data/exercises/owner-program-map.json`. تمرين بلا ربط يُفشل المحوّل.
- `barbellOptionFromWeek5` ← `ProgramItem.variants[0]`: `kind: "barbell"`، `fromWeek: 5`، `condition: "clean_technique"`، مع جملته. يظهر في `availableVariants` من الأسبوع 5. التمرين الأصلي يبقى الافتراضي ولا يُبدَّل تلقائيًا.

### المراحل

النص الحر في المراحل لا يُحلَّل آليًا. القواعد مكتوبة يدويًا في `lib/programs/owner-rules.ts`، وكل قاعدة لها دليل: مسار في الملف وجملة يجب أن تكون فيه. إذا تغيّر النص يفشل المحوّل ويطلب تحديث القواعد.

| الأسابيع | المرحلة | التكرارات الاحتياطية | الدائرة | الحمل | التزلج | الدراجة | فترات التجديف | اليوم الهوائي | الخطوات |
|---|---|---|---|---|---|---|---|---|---|
| 1–2 | التأسيس | 3 | 3 | 3 | 4 | 4 | 4 | مشي بميلان 30 د | 7–8 آلاف |
| 3–4 | التأسيس | 2 | 3 | 3 | 4 | 4 | 4 | مشي بميلان 30 د | 7–8 آلاف |
| 5–7 | التصعيد | 1–2 | 4 | 4 | 6 | 5 | 4 | جري 2 د + مشي 1 د × 8–10 | 8–10 آلاف |
| 8 | تخفيف | بدون فشل | 2 | 2 | 3 | 3 | 2 | جري 2 د + مشي 1 د × 8–10 | غير مذكور |
| 9–12 | التنشيف | 1–2 | 5 (أو 4 أثقل) | 4 | 8 | 6 | 4 | جري متواصل 20–25 د + انطلاقات | 10 آلاف |
| 13–15 | التحديد | 1–2 | 5 | 4 | 8 | 6 | 4 | جري 30 د + انطلاقات | 10–12 ألف |
| 16 | تقييم | بدون فشل | 2 | 2 | 4 | 3 | 2 | جري 30 د + 3 انطلاقات | غير مذكور |

في الأسبوعين 8 و16 كل بند يُعدّ بالمجموعات ينزل للنصف (تقريب لأعلى). اختبار اللياقة: الأسبوع 1، وآخر الأسبوع 8، وآخر الأسبوع 16. جري 3 كم: الأسبوع 16. ملاحظات التغذية تبقى نصًا في `nutritionNotes` بلا حساب.

## 4. التفسيرات

القائمة الكاملة في `OWNER_INTERPRETATIONS` (عربي وإنجليزي، ومعها النص الأصلي). ما عليه «يحتاج تأكيد» اختيار منّا قد يراه المالك بشكل آخر.

| المعرّف | ماذا اخترنا | يحتاج تأكيد |
|---|---|---|
| `conditioning-rounds-source` | أرقام الجولات في نص المراحل تتقدم على أرقام جدول التمارين (الدائرة 5، التزلج 6، الدراجة 6، الحمل 4). | نعم |
| `carry-is-upper-a` | «الحمل» في المراحل = حمل المزارع في علوي (أ). حمل المزارع داخل الدائرة يتبع الدائرة. | نعم |
| `row-intervals-rounds` | فترات التجديف غير مذكورة في المراحل: تبقى 4، و2 في التخفيف. | نعم |
| `week8-rest-halved` | «والباقي نص» = نصف أرقام الأسابيع 5–7: الحمل 2، التزلج 3، الدراجة 3 (نصف 5 لأعلى)، التجديف 2. اليوم الهوائي لا يُنصَّف. | نعم |
| `halve-sets-rounding` | النصف يُقرَّب لأعلى: 4 ← 2، 3 ← 2، 2 ← 1. يشمل البطن والثبات. الإحماء والتهدئة والمشي كما هي. | نعم |
| `deload-no-rir-number` | التخفيف بلا رقم: نعرض «بدون فشل» فقط، والأوزان كما هي. | لا |
| `rir-which-exercises` | التكرارات الاحتياطية على القوة والتضخيم والعزل وصحة الكتف فقط (27 بندًا). | نعم |
| `rir-range-low-bound` | «1 إلى 2» يُعرض كمدى، و`rir = 1` للمدرب. تنبيه «قريبة من الفشل» على العزل فقط. | لا |
| `rir-weeks-9-15` | الأسابيع 9–15 بلا رقم: أبقينا 1–2. | نعم |
| `weeks-9-12-circuit` | الافتراضي 5 جولات، والبديل 4 بوزن أثقل. الحمل يبقى 4. | نعم |
| `weeks-13-15-rounds` | الأسابيع 13–15 على أرقام المرحلة السابقة، والهدف تنزيل الوقت. | نعم |
| `week16-deload` | الأسبوع 16 بقواعد الأسبوع 8 على أرقام الأسابيع 13–15: الحمل 2، التزلج 4، الدراجة 3، التجديف 2، الانطلاقات 3. | نعم |
| `strides-weeks` | الانطلاقات من الأسبوع 9 إلى آخر البرنامج. | نعم |
| `run-walk-total` | مدة الجري/المشي محسوبة: 24 إلى 30 دقيقة. | لا |
| `barbell-option` | خيار البار من الأسبوع 5 إلى آخر البرنامج، اختياري. | نعم |
| `rest-range` | الراحة المكتوبة كمدى: المؤقت على الحد الأدنى. | لا |
| `superset-rest` | السوبر ست: مجموعة من الأول ثم الثاني ثم الراحة المكتوبة (60 ث). | لا |
| `week-order` | ترتيب الأسبوع (القسم 5). | نعم |
| `steps-deload-weeks` | الأسبوعان 8 و16 بلا هدف خطوات. | لا |
| `tests-timing` | توقيت الاختبارات كما في القسم 3. | لا |
| `app-metadata` | العنوان والهدف والمستوى ليست في الملف، فوضعناها نحن. | نعم |

## 5. ترتيب الأسبوع

الملف لا يذكر أيام الأسبوع. فيه ستة أيام مرقمة ويوم راحة.

- أسبوع البرنامج يبدأ يوم `startDate` (يوم البداية الذي يختاره المستخدم) ويمتد 7 أيام. الأسبوع 2 يبدأ بعد 7 أيام، وهكذا.
- الافتراضي لبرنامج المالك: الأيام الستة بترتيب الملف في ستة أيام متتالية، والسابع راحة، أيًّا كان يوم البداية. لذلك `defaultWeekBase = "start"`.
- `customOrder` في `weekPlan`: 7 خانات (معرّف يوم أو `null`) **تبدأ من يوم البداية** لا من السبت. خانة ناقصة أو بمعرّف مجهول تُعامل راحة.
- البرامج الأخرى `defaultWeek` فيها يبدأ من السبت، و`defaultOrder` يديره ليبدأ من يوم البداية. `saturdayOrderToStart` متاحة لتحويل أي ترتيب محفوظ من السبت.
- بعد الأسبوع 16: `currentWeek` يرجع `finished` والأسبوع يبقى 16. `weekPlan` برقم أكبر من 16 يرجع الأسبوع 16 ومعه `finished = true`.

## 6. إضافة برنامج مضمّن جديد

1. ضع بياناته في `data/programs/<الاسم>.json`.
2. إذا كان بنفس شكل ملف المالك، استعمل `parseRawProgram` والمحوّل. إذا كان مكتوبًا بالشكل الداخلي مباشرة، اكتب له مخطط `zod` وتحقق منه عند التحميل.
3. كل `exerciseId` وبديل يجب أن يكون في مكتبة التمارين. `validateProgram(program, knownIds)` من `lib/engine` يفحص ذلك ومعه المعرّفات المكررة وتغطية المراحل.
4. إذا كفت معاملات المحرك (`setsDelta`، `rirTarget`، `deload`) لا تكتب `rules`. إذا احتجت جولات أو RIR لكل أسبوع، اكتب `PhaseRules` لكل مرحلة.
5. أضفه إلى القائمة في `getBuiltinPrograms` داخل `lib/programs/index.ts`.
6. أضف اختبار تطابق له في `tests/unit/programs-<الاسم>.test.ts`.

## 7. الاختبارات

```
npx vitest run tests/unit/programs
```

- `programs-fidelity`: 6 أيام، 55 بندًا و52 تمرينًا بالترتيب، وكل بند بمجموعاته وهدفه وراحته وعضلاته ونصه، والبدائل وخيار البار في المكتبة، والسوبر ست في موضعين، و6 مراحل ببنودها الـ31، و8 نصائح، و18 إطالة. ومعه فحص أن كل مسار وكل نص في الملف الخام موجود في الناتج.
- `programs-resolve`: الجولات والتكرارات الاحتياطية واليوم الهوائي للأسابيع 1 إلى 16 بأرقام مكتوبة يدويًا، و`currentWeek` و`weekPlan`.
- `programs-schema`: أخطاء الملف الخام والمحلّلات.

## 8. حدود معروفة

- عنوان البرنامج وملخصه وهدفه ومستواه ليست في الملف.
- الترجمة الإنجليزية موجودة للعناوين القصيرة فقط (`lib/programs/labels.ts`). الجمل والملاحظات والنصائح وبنود المراحل عربية فقط، وحقلها الإنجليزي فارغ.
- `ProgramPhase.intent` فارغ في برنامج المالك؛ النص في `itemsText`.
- `ProgramDay.heavy` غير معبّأ لبرنامج المالك.
