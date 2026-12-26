# سجل المهارات المركبة

| المهارة | المصدر | النسخة (commit) | السبب |
|---|---|---|---|
| `frontend-design` | `github.com/anthropics/skills` | `719bc4d` | اتجاه تصميم مميز بدل شكل القوالب الجاهزة |
| `react-best-practices` | `github.com/vercel-labs/agent-skills` | `18e8440` | قواعد أداء رياكت ونكست عند كتابة ومراجعة الواجهة |
| `web-design-guidelines` | `github.com/vercel-labs/agent-skills` | `18e8440` | مراجعة الواجهة وسهولة الوصول (القواعد مضمّنة، لا تتصل بالشبكة) |
| `supabase-postgres-best-practices` | `github.com/supabase/agent-skills` | `c9be0e9` | صلاحيات الصف والفهارس وتأمين القاعدة |
| `supabase` | `github.com/supabase/agent-skills` | `c9be0e9` | استخدام صحيح للحسابات والتخزين والمفاتيح |

فُحصت قبل التركيب: كلها ملفات نصية بدون سكربتات تنفيذية، ولا تطلب مفاتيح ولا ترسل بيانات. استُبعدت `webapp-testing` لأنها مبنية على بايثون ونحن نستخدم بلايرايت مباشرة، و`deploy-to-vercel` و`vercel-cli-with-tokens` لأنها تتعامل مع رموز دخول والنشر يحتاج موافقة المالك.

## حزم المرحلة 4 (الحسابات) — 2026-12-25

| الحزمة | النسخة (مثبتة) | السبب |
|---|---|---|
| `@supabase/supabase-js` | 2.121.0 | عميل سوبابيس (الحسابات، المزامنة، دوال القاعدة) |
| `@supabase/ssr` | 0.12.7 | جلسة سوبابيس بالكوكيز في نكست (السيرفر و`proxy.ts`) |

لا حزم أخرى. `npm audit` بعد التركيب: صفر ثغرات.
