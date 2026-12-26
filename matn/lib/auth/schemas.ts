import { z } from "zod";
import { ageStatus, todayInRiyadh } from "./age";
import { passwordIssues, PASSWORD_MAX } from "./password";
import { normalizeSaudiPhone, toLatinDigits } from "./phone";

/**
 * مخططات الإدخال لكل مسارات الحسابات. تُستخدم في المتصفح (رسالة فورية) وفي السيرفر (الحكم الفعلي).
 * رمز الخطأ = مفتاح رسالة في lib/i18n/messages/auth.ts بعد البادئة `auth.error.`.
 */

export const NAME_MAX = 80;

/**
 * محارف غير مرئية لا تُقبل في أي اسم يراه طرف آخر (AUD-11b): محارف التحكم، علامات الاتجاه (LRM/RLM/ALM والتضمين والعزل)،
 * عديمة العرض (ZWSP/ZWNJ/ZWJ/WJ/BOM)، فواصل السطر والفقرة، حشوات هانغل، محددات التنويع، ومحارف الوسوم.
 * نفس القائمة في القاعدة: private.name_invisible_pattern (ترحيل 20261226000800). القاعدة هي الحكم؛ هذا للرسالة الفورية.
 */
const INVISIBLE_NAME_CHARS =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/u;

/** اسم المدرب الظاهر: غير المرئي فقط (يُعرض كنص، والأقواس الزاوية فيه نص عادي). */
export function hasInvisibleNameChars(value: string): boolean {
  return INVISIBLE_NAME_CHARS.test(value);
}

/** اسم الحساب: غير المرئي و < >. */
export function hasForbiddenNameChars(value: string): boolean {
  return INVISIBLE_NAME_CHARS.test(value) || /[<>]/.test(value);
}

export const fullNameSchema = z
  .string()
  // المسافات العادية تُوحَّد؛ ما عداها من الفواصل غير المرئية يُرفض ولا يُحوَّل بصمت.
  .transform((v) => v.normalize("NFC").replace(/[ \t\u00a0]+/g, " ").trim())
  .pipe(z.string().min(2, "name_short").max(NAME_MAX, "name_long").refine((v) => !hasForbiddenNameChars(v), "name_invalid"));

export const emailSchema = z
  .string()
  .transform((v) => toLatinDigits(v).trim().toLowerCase())
  .pipe(z.string().max(254, "email_invalid").email("email_invalid"));

export const phoneSchema = z.string().max(40, "phone_invalid").transform((v, ctx) => {
  const normalized = normalizeSaudiPhone(v);
  if (!normalized) {
    ctx.addIssue({ code: "custom", message: "phone_invalid" });
    return z.NEVER;
  }
  return normalized;
});

export const birthDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "birth_invalid");

const passwordField = z.string().min(1, "password_required").max(PASSWORD_MAX * 4, "password_too_long");
const turnstileToken = z.string().max(4096).optional();

export const signupSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    phone: phoneSchema,
    birthDate: birthDateSchema,
    password: passwordField,
    passwordConfirm: z.string().max(PASSWORD_MAX * 4),
    guardianAck: z.boolean().optional(),
    privacyAck: z.literal(true, { message: "privacy_required" }),
    turnstileToken,
  })
  .superRefine((v, ctx) => {
    const issues = passwordIssues(v.password, { email: v.email, fullName: v.fullName, phone: v.phone });
    if (issues.length > 0) ctx.addIssue({ code: "custom", path: ["password"], message: `password_${issues[0]}` });
    if (v.password !== v.passwordConfirm) ctx.addIssue({ code: "custom", path: ["passwordConfirm"], message: "password_mismatch" });
    const status = ageStatus(v.birthDate, todayInRiyadh());
    if (status === "invalid" || status === "too_old") ctx.addIssue({ code: "custom", path: ["birthDate"], message: "birth_invalid" });
    else if (status === "too_young") ctx.addIssue({ code: "custom", path: ["birthDate"], message: "birth_too_young" });
    else if (status === "minor" && v.guardianAck !== true) ctx.addIssue({ code: "custom", path: ["guardianAck"], message: "guardian_required" });
  });
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordField,
  turnstileToken,
});

export const emailOnlySchema = z.object({ email: emailSchema, turnstileToken });

export const newPasswordSchema = z
  .object({ password: passwordField, passwordConfirm: z.string().max(PASSWORD_MAX * 4) })
  .superRefine((v, ctx) => {
    const issues = passwordIssues(v.password);
    if (issues.length > 0) ctx.addIssue({ code: "custom", path: ["password"], message: `password_${issues[0]}` });
    if (v.password !== v.passwordConfirm) ctx.addIssue({ code: "custom", path: ["passwordConfirm"], message: "password_mismatch" });
  });

// صارم: أي حقل غير هذه الأربعة (مثل role أو disabledAt) يُرفض الطلب كله بدل تجاهله بصمت.
export const profileUpdateSchema = z
  .strictObject({
    fullName: fullNameSchema.optional(),
    phone: phoneSchema.optional(),
    birthDate: birthDateSchema.optional(),
    sex: z.enum(["male", "female"]).optional(),
  })
  .superRefine((v, ctx) => {
    if (Object.values(v).every((x) => x === undefined)) ctx.addIssue({ code: "custom", path: [], message: "invalid" });
    if (v.birthDate !== undefined) {
      const status = ageStatus(v.birthDate, todayInRiyadh());
      if (status === "invalid" || status === "too_old") ctx.addIssue({ code: "custom", path: ["birthDate"], message: "birth_invalid" });
      else if (status === "too_young") ctx.addIssue({ code: "custom", path: ["birthDate"], message: "birth_too_young" });
    }
  });

export const logoutSchema = z.object({ scope: z.enum(["local", "global"]).default("local") });

export const deleteAccountSchema = z.object({
  /** التأكيد الثاني: المستخدم يكتب إيميله كاملًا. */
  confirmEmail: emailSchema,
  /** لحسابات كلمة السر: إعادة إدخالها. حسابات قوقل بلا كلمة سر. */
  password: z.string().max(PASSWORD_MAX * 4).optional(),
});

export const uuidSchema = z.string().uuid();

export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/** يقبل معرّف يوتيوب أو رابطًا من نطاقات يوتيوب المعروفة فقط، ويرجع المعرّف. لا نخترع ولا نخمّن. */
export function parseYoutubeId(input: string): string | null {
  const raw = input.trim();
  if (YOUTUBE_ID.test(raw)) return raw;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1);
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(?:embed|shorts|live)\/([^/]+)$/.exec(u.pathname);
      id = m ? m[1] : null;
    }
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

export const exerciseOverrideSchema = z.object({
  exerciseId: z.string().min(1).max(120).regex(/^[A-Za-z0-9_.:-]+$/),
  hidden: z.boolean().optional(),
  nameAr: z.string().trim().min(1).max(120).refine((v) => !/[\u0000-\u001f\u007f]/.test(v)).optional(),
  instructionsAr: z.string().trim().min(1).max(4000).optional(),
  // فارغ = احذف الفيديو. غير الفارغ يجب أن يكون معرّفًا أو رابط يوتيوب صالحًا.
  youtube: z.string().max(200).refine((v) => v.trim() === "" || parseYoutubeId(v) !== null, "youtube_invalid").optional(),
});

export const appSettingsSchema = z
  .object({ signupOpen: z.boolean().optional(), indexingAllowed: z.boolean().optional() })
  .refine((v) => v.signupOpen !== undefined || v.indexingAllowed !== undefined);

/** أول رمز خطأ لكل حقل: { email: "email_invalid", … }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!(key in out)) out[key] = /^[a-z_]+$/.test(issue.message) ? issue.message : "invalid";
  }
  return out;
}
