import { z } from "zod";

/**
 * متغيرات البيئة: مصدر واحد للتحقق. الدوال هنا صافية (تأخذ الكائن كمدخل) حتى تُختبر بلا بيئة حقيقية.
 * الرسائل تذكر اسم المتغير فقط، ولا تطبع قيمته أبدًا.
 */

const url = z.string().trim().url();
const nonEmpty = z.string().trim().min(1);

export const PUBLIC_KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "NEXT_PUBLIC_SITE_URL"] as const;
export const SERVER_KEYS = ["SUPABASE_SERVICE_ROLE_KEY", "TURNSTILE_SECRET_KEY", "OWNER_EMAILS"] as const;
export type EnvSource = Readonly<Record<string, string | undefined>>;

export interface PublicEnv {
  /** هل الحسابات مفعّلة في هذا النشر؟ (رابط سوبابيس + المفتاح العام موجودان وصالحان) */
  accountsConfigured: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  turnstileSiteKey: string | null;
  siteUrl: string | null;
  /** زر قوقل يظهر فقط إذا فعّله المالك في سوبابيس ثم وضع هذا العلم. */
  googleEnabled: boolean;
}

export interface ServerEnv {
  serviceRoleKey: string | null;
  turnstileSecret: string | null;
  ownerEmails: readonly string[];
  rateLimitSalt: string;
  /**
   * الترويسة التي يكتب فيها الوسيط الموثوق عنوان العميل (صغيرة الحروف)، أو null = لا ترويسة موثوقة:
   * كل العملاء يُحسبون عنوانًا واحدًا بدل تصديق ترويسة يكتبها العميل نفسه. في الإنتاج null يمنع التشغيل (envProblems).
   */
  trustedIpHeader: string | null;
}

const IP_HEADERS = ["x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for", "cf-connecting-ip", "fly-client-ip"] as const;

/** TRUSTED_IP_HEADER صريح، وإلا على فيرسل ترويسته الخاصة، وإلا لا شيء. قيمة غير معروفة = لا شيء. */
export function parseTrustedIpHeader(source: EnvSource): string | null {
  const explicit = read(source, "TRUSTED_IP_HEADER")?.toLowerCase() ?? null;
  if (explicit === "none") return null;
  if (explicit) return (IP_HEADERS as readonly string[]).includes(explicit) ? explicit : null;
  return read(source, "VERCEL") === "1" ? "x-vercel-forwarded-for" : null;
}

export class EnvError extends Error {
  /** أسماء المتغيرات الناقصة أو غير الصالحة (أسماء فقط). */
  readonly variables: readonly string[];
  constructor(variables: readonly string[]) {
    super(`إعداد ناقص أو غير صالح في متغيرات البيئة: ${variables.join(", ")} — راجع docs/setup-accounts.md`);
    this.name = "EnvError";
    this.variables = variables;
  }
}

function read(source: EnvSource, key: string): string | null {
  const value = source[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function origin(value: string | null): string | null {
  if (!value || !url.safeParse(value).success) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** القراءة المتسامحة: القيمة غير الصالحة = غير موجودة. `problems` يحدد ما يمنع التشغيل. */
export function parsePublicEnv(source: EnvSource): PublicEnv {
  const supabaseUrl = origin(read(source, "NEXT_PUBLIC_SUPABASE_URL"));
  const supabaseAnonKey = read(source, "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const accountsConfigured = supabaseUrl !== null && supabaseAnonKey !== null;
  return {
    accountsConfigured,
    supabaseUrl: accountsConfigured ? supabaseUrl : null,
    supabaseAnonKey: accountsConfigured ? supabaseAnonKey : null,
    turnstileSiteKey: read(source, "NEXT_PUBLIC_TURNSTILE_SITE_KEY"),
    siteUrl: origin(read(source, "NEXT_PUBLIC_SITE_URL")),
    googleEnabled: accountsConfigured && read(source, "NEXT_PUBLIC_AUTH_GOOGLE") === "1",
  };
}

export function parseOwnerEmails(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const email = z.string().email();
  return [...new Set(raw.split(/[,\s;]+/).map((e) => e.trim().toLowerCase()).filter((e) => e !== "" && email.safeParse(e).success))];
}

export function parseServerEnv(source: EnvSource): ServerEnv {
  return {
    serviceRoleKey: read(source, "SUPABASE_SERVICE_ROLE_KEY"),
    turnstileSecret: read(source, "TURNSTILE_SECRET_KEY"),
    ownerEmails: parseOwnerEmails(read(source, "OWNER_EMAILS")),
    // ملح بصمات حد المحاولات: مفتاح الخدمة سري وثابت لكل نشر، فلا نحتاج متغيرًا إضافيًا.
    rateLimitSalt: read(source, "RATE_LIMIT_SALT") ?? read(source, "SUPABASE_SERVICE_ROLE_KEY") ?? "matn-local",
    trustedIpHeader: parseTrustedIpHeader(source),
  };
}

const ACCOUNT_KEYS = [...PUBLIC_KEYS, ...SERVER_KEYS] as const;

/**
 * ما الذي يمنع التشغيل؟ يرجع أسماء المتغيرات الناقصة/غير الصالحة.
 * - لا شيء من متغيرات الحسابات موجود → وضع الضيف المحلي، لا مشكلة (في أي بيئة).
 * - بعضها موجود → في الإنتاج يجب أن تكتمل كلها (إعداد نصفي أخطر من عدمه: تسجيل بلا فحص إنسان، أو لوحة بلا مالك)،
 *   ومعها TRUSTED_IP_HEADER إن لم يكن النشر على فيرسل (RL-01).
 * - خارج الإنتاج: يكفي رابط سوبابيس ومفتاحه العام معًا؛ الباقي اختياري (فحص الإنسان يُخفى إن غاب مفتاحه).
 */
export function envProblems(source: EnvSource, production: boolean): string[] {
  const present = ACCOUNT_KEYS.filter((k) => read(source, k) !== null);
  if (present.length === 0) return [];
  const problems = new Set<string>();
  const need = (key: string, check: z.ZodType = nonEmpty) => {
    const value = read(source, key);
    if (value === null || !check.safeParse(value).success) problems.add(key);
  };
  const anyPublicSupabase = read(source, "NEXT_PUBLIC_SUPABASE_URL") !== null || read(source, "NEXT_PUBLIC_SUPABASE_ANON_KEY") !== null;
  if (production || anyPublicSupabase) {
    need("NEXT_PUBLIC_SUPABASE_URL", url);
    need("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  if (production) {
    need("NEXT_PUBLIC_SITE_URL", url);
    need("NEXT_PUBLIC_TURNSTILE_SITE_KEY");
    need("SUPABASE_SERVICE_ROLE_KEY");
    need("TURNSTILE_SECRET_KEY");
    if (parseOwnerEmails(read(source, "OWNER_EMAILS")).length === 0) problems.add("OWNER_EMAILS");
    const site = read(source, "NEXT_PUBLIC_SITE_URL");
    if (site && origin(site) && new URL(site).protocol !== "https:" && !/^(localhost|127\.0\.0\.1)$/.test(new URL(site).hostname)) {
      problems.add("NEXT_PUBLIC_SITE_URL");
    }
    // RL-01: بلا ترويسة موثوقة كل الزوار عنوان واحد، وزائر واحد يستنفد حد الجميع. على فيرسل الترويسة تلقائية؛
    // على أي استضافة أخرى يجب تسمية الترويسة التي يكتبها الوسيط (قيمة غير معروفة أو none = غير مضبوطة).
    if (parseTrustedIpHeader(source) === null) problems.add("TRUSTED_IP_HEADER");
  } else {
    for (const key of ["NEXT_PUBLIC_SITE_URL"]) if (read(source, key) !== null) need(key, url);
  }
  // المفتاح السري لا يُسمّى أبدًا باسم عام.
  for (const key of Object.keys(source)) {
    if (key.startsWith("NEXT_PUBLIC_") && /SERVICE_ROLE|SECRET/i.test(key) && read(source, key) !== null) problems.add(key);
  }
  return [...problems].sort();
}

/** يوقف التشغيل برسالة تسمّي المتغيرات (بلا قيم). */
export function assertEnv(source: EnvSource, production: boolean): void {
  const problems = envProblems(source, production);
  if (problems.length > 0) throw new EnvError(problems);
}
