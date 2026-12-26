/**
 * «نية الرابط» (AUD-01): رابط استرجاع كلمة السر يُدخل المتصفح في حساب، فلا يُقبل إلا في المتصفح
 * الذي طلبه ولنفس الإيميل. عند الطلب نضع كوكي HttpOnly فيه بصمة الإيميل؛ عند فتح الرابط نطابقها
 * مع إيميل الحساب الذي فتحه الرابط. رابط صنعه شخص آخر لحسابه هو لا يطابق أبدًا.
 * دوال صافية (البصمة فقط)؛ قراءة وكتابة الكوكي في المسارات.
 */

export const LINK_INTENT_COOKIE = "matn-link-intent";
export const LINK_INTENT_MAX_AGE = 3600;

export async function linkIntentValue(email: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}\nlink-intent\n${email.trim().toLowerCase()}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function linkIntentMatches(cookie: string | null | undefined, email: string | null | undefined, salt: string): Promise<boolean> {
  if (!cookie || !email || !/^[0-9a-f]{32}$/.test(cookie)) return false;
  const expected = await linkIntentValue(email, salt);
  // مقارنة بزمن ثابت.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ cookie.charCodeAt(i);
  return diff === 0;
}

export function linkIntentCookie(value: string, production: boolean): { name: string; value: string; httpOnly: true; sameSite: "strict"; secure: boolean; path: string; maxAge: number } {
  // SameSite=Strict يكفي: الكوكي يُقرأ في طلب POST من صفحة الموقع نفسها، لا في التنقل القادم من البريد.
  return { name: LINK_INTENT_COOKIE, value, httpOnly: true, sameSite: "strict", secure: production, path: "/api/auth", maxAge: value === "" ? 0 : LINK_INTENT_MAX_AGE };
}
