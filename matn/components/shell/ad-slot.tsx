/**
 * المكان الوحيد للإعلانات (DESIGN.md §12). الآن يرجع فراغًا بلا ارتفاع: لا إعلانات في هذه النسخة.
 *
 * المواضع المسموحة فقط (دائمًا بعد المحتوى، موضع واحد في الشاشة، 24px على الأقل عن الفعل الأساسي):
 *  - "library-end": آخر قائمة مكتبة التمارين.
 *  - "progress-end": آخر شاشة التطور.
 *  - "weekly-report-end": آخر التقرير الأسبوعي.
 *
 * ممنوع نهائيًا: أي مسار تحت /workout، مؤقت الراحة، الأوراق والمربعات، شاشات التسجيل والدخول،
 * الجاهزية، ووضع الإصابة. لا يثبت أسفل الشاشة ولا يأخذ مكان الشريط السفلي.
 * تفعيله لاحقًا يحتاج: ارتفاعًا محجوزًا ثابتًا، كلمة «إعلان» ظاهرة، تحديث سياسة الخصوصية، وموافقة جديدة.
 */
export type AdPlacement = "library-end" | "progress-end" | "weekly-report-end";

export const AD_PLACEMENTS: readonly AdPlacement[] = ["library-end", "progress-end", "weekly-report-end"];

export interface AdSlotProps {
  placement: AdPlacement;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- الموضع موثَّق في نقطة الاستخدام حتى قبل تفعيل الإعلانات.
export function AdSlot(_props: AdSlotProps): null {
  return null;
}
