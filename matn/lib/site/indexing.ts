/**
 * مفتاح الفهرسة الوحيد للموقع. الآن مغلق دائمًا: robots.txt يمنع كل الزواحف وكل صفحة تحمل noindex.
 * مرحلة لاحقة تضيف مفتاحًا يتحكم به المالك؛ غيّر هذه الدالة فقط وكل الباقي يتبعها.
 */
export function isIndexingAllowed(): boolean {
  return false;
}
