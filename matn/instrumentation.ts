/**
 * يعمل مرة عند إقلاع السيرفر، قبل استقبال أي طلب.
 * إعداد الحسابات النصفي في الإنتاج يوقف الموقع برسالة تسمّي المتغير الناقص (بلا قيمته).
 * لا متغيرات حسابات إطلاقًا = وضع الضيف المحلي، والموقع يعمل.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertEnv } = await import("./lib/env/schema");
  assertEnv(process.env, process.env.NODE_ENV === "production");
}
