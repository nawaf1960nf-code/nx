import { describe, expect, it } from "vitest";
import { assertEnv, EnvError, envProblems, parseOwnerEmails, parsePublicEnv, parseServerEnv } from "@/lib/env/schema";

// قيم وهمية بشكل صحيح فقط؛ ليست مفاتيح حقيقية.
const FULL = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-test-value",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-test-value",
  NEXT_PUBLIC_SITE_URL: "https://matn.example",
  SUPABASE_SERVICE_ROLE_KEY: "service-test-value",
  TURNSTILE_SECRET_KEY: "turnstile-test-value",
  OWNER_EMAILS: "Owner@Example.com",
  TRUSTED_IP_HEADER: "x-real-ip",
};
const without = (...keys: (keyof typeof FULL)[]) => Object.fromEntries(Object.entries(FULL).filter(([k]) => !(keys as string[]).includes(k)));

describe("envProblems", () => {
  it("لا متغيرات حسابات إطلاقًا = وضع الضيف، بلا مشاكل حتى في الإنتاج", () => {
    expect(envProblems({}, true)).toEqual([]);
    expect(envProblems({ NODE_ENV: "production", PORT: "3000" }, true)).toEqual([]);
    expect(envProblems({ NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "  " }, true)).toEqual([]);
  });
  it("إعداد كامل في الإنتاج = بلا مشاكل", () => {
    expect(envProblems(FULL, true)).toEqual([]);
  });
  it.each(Object.keys(FULL) as (keyof typeof FULL)[])("الإنتاج يتوقف إذا نقص %s ويسمّيه", (key) => {
    expect(envProblems(without(key), true)).toEqual([key]);
  });
  it("يسمّي كل الناقص مرتبًا", () => {
    expect(envProblems({ NEXT_PUBLIC_SUPABASE_URL: FULL.NEXT_PUBLIC_SUPABASE_URL }, true)).toEqual([
      "NEXT_PUBLIC_SITE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
      "OWNER_EMAILS",
      "SUPABASE_SERVICE_ROLE_KEY",
      "TRUSTED_IP_HEADER",
      "TURNSTILE_SECRET_KEY",
    ]);
  });
  it("RL-01: الإنتاج مع حسابات يتوقف بلا ترويسة عنوان موثوقة، إلا على فيرسل حيث هي تلقائية", () => {
    const noHeader = without("TRUSTED_IP_HEADER");
    expect(envProblems(noHeader, true)).toEqual(["TRUSTED_IP_HEADER"]);
    expect(envProblems({ ...noHeader, VERCEL: "1" }, true)).toEqual([]);
    // «none» وقيمة غير معروفة = غير مضبوطة، حتى على فيرسل (none هناك يطفئ الترويسة التلقائية)
    expect(envProblems({ ...noHeader, TRUSTED_IP_HEADER: "none" }, true)).toEqual(["TRUSTED_IP_HEADER"]);
    expect(envProblems({ ...noHeader, VERCEL: "1", TRUSTED_IP_HEADER: "none" }, true)).toEqual(["TRUSTED_IP_HEADER"]);
    expect(envProblems({ ...noHeader, TRUSTED_IP_HEADER: "x-anything-i-like" }, true)).toEqual(["TRUSTED_IP_HEADER"]);
    for (const h of ["x-real-ip", "X-Forwarded-For", "cf-connecting-ip", "fly-client-ip", "x-vercel-forwarded-for"]) expect(envProblems({ ...noHeader, TRUSTED_IP_HEADER: h }, true), h).toEqual([]);
    // وضع الضيف وخارج الإنتاج لا يتأثران
    expect(envProblems({ TRUSTED_IP_HEADER: "none" }, true)).toEqual([]);
    expect(envProblems(noHeader, false)).toEqual([]);
    expect(() => assertEnv(noHeader, true)).toThrow(/TRUSTED_IP_HEADER/);
  });
  it("قيم غير صالحة تُعامل كناقصة", () => {
    expect(envProblems({ ...FULL, NEXT_PUBLIC_SUPABASE_URL: "not a url" }, true)).toEqual(["NEXT_PUBLIC_SUPABASE_URL"]);
    expect(envProblems({ ...FULL, OWNER_EMAILS: "not-an-email" }, true)).toEqual(["OWNER_EMAILS"]);
    expect(envProblems({ ...FULL, NEXT_PUBLIC_SITE_URL: "http://matn.example" }, true)).toEqual(["NEXT_PUBLIC_SITE_URL"]);
    expect(envProblems({ ...FULL, NEXT_PUBLIC_SITE_URL: "http://localhost:3221" }, true)).toEqual([]);
  });
  it("خارج الإنتاج: يكفي رابط سوبابيس ومفتاحه العام معًا", () => {
    expect(envProblems(without("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "OWNER_EMAILS", "NEXT_PUBLIC_SITE_URL"), false)).toEqual([]);
    expect(envProblems({ NEXT_PUBLIC_SUPABASE_URL: FULL.NEXT_PUBLIC_SUPABASE_URL }, false)).toEqual(["NEXT_PUBLIC_SUPABASE_ANON_KEY"]);
  });
  it("مفتاح سري باسم عام مرفوض دائمًا", () => {
    expect(envProblems({ ...FULL, NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "x" }, true)).toEqual(["NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"]);
    expect(envProblems({ ...FULL, NEXT_PUBLIC_TURNSTILE_SECRET: "x" }, false)).toEqual(["NEXT_PUBLIC_TURNSTILE_SECRET"]);
  });
});

describe("assertEnv", () => {
  it("الرسالة تسمّي المتغير ولا تحتوي أي قيمة", () => {
    const source = { ...without("TURNSTILE_SECRET_KEY"), SUPABASE_SERVICE_ROLE_KEY: "super-secret-value-123" };
    let caught: unknown;
    try {
      assertEnv(source, true);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(EnvError);
    const error = caught as EnvError;
    expect(error.variables).toEqual(["TURNSTILE_SECRET_KEY"]);
    expect(error.message).toContain("TURNSTILE_SECRET_KEY");
    for (const value of Object.values(source)) expect(error.message).not.toContain(value);
    expect(JSON.stringify(error)).not.toContain("super-secret-value-123");
  });
  it("لا يرمي في وضع الضيف ولا مع إعداد كامل", () => {
    expect(() => assertEnv({}, true)).not.toThrow();
    expect(() => assertEnv(FULL, true)).not.toThrow();
  });
});

describe("parse", () => {
  it("بلا مفاتيح: الحسابات غير مفعّلة", () => {
    const env = parsePublicEnv({});
    expect(env).toEqual({ accountsConfigured: false, supabaseUrl: null, supabaseAnonKey: null, turnstileSiteKey: null, siteUrl: null, googleEnabled: false });
  });
  it("نصف إعداد = غير مفعّلة (لا عميل بنصف مفاتيح)", () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: FULL.NEXT_PUBLIC_SUPABASE_URL }).accountsConfigured).toBe(false);
    expect(parsePublicEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: "x" }).supabaseAnonKey).toBeNull();
  });
  it("إعداد كامل", () => {
    const env = parsePublicEnv({ ...FULL, NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co/rest/v1/", NEXT_PUBLIC_AUTH_GOOGLE: "1" });
    expect(env.accountsConfigured).toBe(true);
    expect(env.supabaseUrl).toBe("https://abcdefghijklmnop.supabase.co");
    expect(env.googleEnabled).toBe(true);
    expect(parsePublicEnv(FULL).googleEnabled).toBe(false);
  });
  it("قائمة المالكين: تطبيع وإزالة التكرار والباطل", () => {
    expect(parseOwnerEmails(" A@x.co, b@x.co ;a@X.CO\nnot-email ")).toEqual(["a@x.co", "b@x.co"]);
    expect(parseOwnerEmails(undefined)).toEqual([]);
    expect(parseServerEnv(FULL).ownerEmails).toEqual(["owner@example.com"]);
    expect(parseServerEnv({}).serviceRoleKey).toBeNull();
  });
  it("ترويسة عنوان العميل الموثوقة (AUD-07): لا شيء افتراضيًا، ترويسة فيرسل على فيرسل، والقيمة المجهولة لا تُقبل", () => {
    expect(parseServerEnv({}).trustedIpHeader).toBeNull();
    expect(parseServerEnv({ VERCEL: "1" }).trustedIpHeader).toBe("x-vercel-forwarded-for");
    expect(parseServerEnv({ TRUSTED_IP_HEADER: "X-Real-IP" }).trustedIpHeader).toBe("x-real-ip");
    expect(parseServerEnv({ VERCEL: "1", TRUSTED_IP_HEADER: "cf-connecting-ip" }).trustedIpHeader).toBe("cf-connecting-ip");
    expect(parseServerEnv({ VERCEL: "1", TRUSTED_IP_HEADER: "none" }).trustedIpHeader).toBeNull();
    expect(parseServerEnv({ TRUSTED_IP_HEADER: "x-anything-i-like" }).trustedIpHeader).toBeNull();
  });
});
