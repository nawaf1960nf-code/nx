/**
 * قواعد قوة كلمة السر. هذه فحوص إدخال فقط: كلمة السر لا تُخزَّن ولا تُسجَّل هنا ولا في أي مكان عندنا؛
 * تذهب مباشرة إلى سوبابيس (Auth) الذي يحفظ بصمتها.
 */

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 72; // حد bcrypt في سوبابيس

export type PasswordIssue = "too_short" | "too_long" | "no_letter" | "no_digit" | "common" | "contains_email" | "contains_name" | "repeated";

export interface PasswordContext {
  email?: string;
  fullName?: string;
  phone?: string;
}

// قائمة قصيرة لأشهر الكلمات؛ القائمة الكبيرة (تسريبات) يفحصها سوبابيس إن فُعّل خيار «Leaked password protection».
const COMMON = new Set([
  "password", "password1", "password12", "password123", "1234567890", "12345678910", "123456789a", "qwertyuiop", "qwerty12345",
  "1q2w3e4r5t", "iloveyou123", "aa12345678", "abc1234567", "a123456789", "0123456789", "9876543210", "letmein123", "welcome123",
  "admin12345", "0500000000", "0555555555",
]);

function norm(value: string): string {
  return value.toLowerCase().normalize("NFKC");
}

/** يرجع قائمة المشاكل (فارغة = مقبولة). */
export function passwordIssues(password: string, ctx: PasswordContext = {}): PasswordIssue[] {
  const issues: PasswordIssue[] = [];
  const length = [...password].length;
  if (length < PASSWORD_MIN) issues.push("too_short");
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) issues.push("too_long");
  if (!/\p{L}/u.test(password)) issues.push("no_letter");
  if (!/\p{Nd}/u.test(password)) issues.push("no_digit");
  const p = norm(password);
  if (COMMON.has(p)) issues.push("common");
  if (length > 0 && new Set([...p]).size <= 2) issues.push("repeated");

  const local = ctx.email ? norm(ctx.email).split("@")[0] : "";
  if (local.length >= 3 && p.includes(local)) issues.push("contains_email");
  const nameParts = ctx.fullName ? norm(ctx.fullName).split(/\s+/).filter((part) => [...part].length >= 3) : [];
  if (nameParts.some((part) => p.includes(part))) issues.push("contains_name");
  // رقم الجوال ككلمة سر (بأي صيغة) يُعامل ككلمة شائعة.
  const phoneTail = ctx.phone ? ctx.phone.replace(/\D/g, "").slice(-9) : "";
  if (phoneTail.length === 9 && p.replace(/\D/g, "").includes(phoneTail) && !issues.includes("common")) issues.push("common");
  return issues;
}

export function isPasswordAcceptable(password: string, ctx: PasswordContext = {}): boolean {
  return passwordIssues(password, ctx).length === 0;
}
