# data/exercises

ملفات مولَّدة. لا تُعدَّل يدويًا؛ التعديل في `tools/exercises/curated/` ثم:

```
node tools/exercises/import.mjs
```

| الملف | المحتوى |
| --- | --- |
| `index.json` | الفهرس الخفيف لكل التمارين (كل حقول `Exercise` عدا الخطوات والأخطاء والتنفس، مع `mechanic` و`sourceId`). مرتب بالشيوع. |
| `detail/<muscle>.json` | النصوص الطويلة `{ id: { steps, mistakes, breathing } }` مقسمة حسب أول عضلة أساسية؛ تُحمَّل عند فتح التمرين. |
| `source-ids.json` | `bySourceId`: معرف المصدر ← معرفنا. `redirects`: معرف kebab قديم ← معرف برنامج المالك الذي حل محله. |
| `owner-program-map.json` | لكل تمرين في `data/programs/program.json`: `alternativeId` و`barbellOptionId` مع تسمية المالك الحرفية. |
| `stats.json` | الأعداد بعد آخر تشغيل. |

الاستخدام من الكود عبر `lib/exercises` فقط (`getExercise`, `searchExercises`, `alternativesFor`, `byMuscles`).

قاعدة المعرف: معرف المصدر بأحرف صغيرة، وكل سلسلة أحرف غير `[a-z0-9]` تصير `-` واحدة، بلا شرطة في الطرفين.
تمارين برنامج المالك تحمل معرفاته هو، والمعرف القديم يبقى صالحًا عبر `redirects`.

`review.muscles` و`review.text` لا تكون `true` إلا لما اجتاز مراجعتين. ما عداه نصه العربي فارغ عمدًا
(الخطوات إنجليزية من المصدر فقط) ولا يُعرض شرحه. `review.video` دائمًا `false` ولا يوجد أي `youtubeId`.
