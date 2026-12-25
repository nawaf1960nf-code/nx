/**
 * نص الإسناد الإلزامي لصفحة «المصادر» داخل التطبيق (التفاصيل في docs/body3d.md).
 * المجسمات المشتقة (public/models/body-*.glb والرسم الثنائي) مرخّصة بنفس الترخيص (المشاركة بالمثل).
 */
export const BODY_MODEL_ATTRIBUTION = {
  text: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution-Share Alike 2.1 Japan",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en",
  sourceUrl: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/",
  changes: {
    ar: "عُدّل عن الأصل: دُمجت الأجزاء في مجموعات عضلية، بُسّطت الشبكات، حُذفت الأسطح المخفية، واشتُقت نسخة أنثوية بتعديل النِّسب.",
    en: "Modified from the original: parts merged into muscle groups, meshes simplified, hidden surfaces removed, and a female variant derived by changing proportions.",
  },
} as const;
