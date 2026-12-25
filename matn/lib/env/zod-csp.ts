import { z } from "zod";

/**
 * في المتصفح: نطفئ «المسار السريع» في zod الذي يجرّب `new Function`.
 * سياسة CSP تمنعه أصلًا (لا unsafe-eval) و zod يكمل بدونه، لكن التجربة نفسها تُسجَّل كمخالفة في كل صفحة.
 * يُستورد مرة واحدة من lib/session/account.tsx (يُحمَّل مع كل صفحة قبل أي تحقق).
 */
if (typeof window !== "undefined") z.config({ jitless: true });
