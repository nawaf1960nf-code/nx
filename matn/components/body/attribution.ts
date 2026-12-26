/**
 * نص الإسناد الإلزامي لصفحة «المصادر» داخل التطبيق (التفاصيل في docs/body3d.md).
 * المجسمات المشتقة (public/models/body-*.glb والرسم الثنائي) مرخّصة بنفس الترخيص (المشاركة بالمثل).
 */
export const BODY_MODEL_ATTRIBUTION = {
  text: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution-Share Alike 2.1 Japan",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en",
  sourceUrl: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/",
  /** مفتاح نص «ما الذي عُدّل» في lib/i18n. */
  changesKey: "body.attribution.changes",
} as const;
