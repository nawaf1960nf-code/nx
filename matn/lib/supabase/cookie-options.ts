/**
 * خصائص كوكيز الجلسة (AUD-06). في الإنتاج تحمل Secure دائمًا: لا تُرسل على اتصال غير مشفَّر.
 * (المتصفحات تعامل http://localhost كسياق آمن، فالتجربة المحلية لبناء الإنتاج تبقى تعمل.)
 * ملف بلا اعتماديات: يستورده عميل المتصفح وعميل السيرفر وproxy.ts.
 */
export const SESSION_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};
