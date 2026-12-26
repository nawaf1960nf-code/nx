export type DataErrorCode =
  | "not_found"
  | "invalid_weight"
  | "invalid_reps"
  | "invalid_value"
  | "session_deleted"
  | "invalid_backup"
  | "guest_target";

/** خطأ بيانات له رمز ثابت؛ الواجهة تترجم الرمز لرسالة عربية (النص هنا للمطور فقط). */
export class DataError extends Error {
  constructor(
    public readonly code: DataErrorCode,
    message: string,
  ) {
    super(message);
    // ليس "DataError": هذا اسم خطأ في IndexedDB، وDexie يعيد تغليف أي خطأ بهذا الاسم فيضيع الرمز.
    this.name = "MatnDataError";
  }
}
