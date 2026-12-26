import { describe, expect, it } from "vitest";
import { ageOn, ageStatus, todayInRiyadh } from "@/lib/auth/age";
import { passwordIssues } from "@/lib/auth/password";
import { formatSaudiPhone, normalizeSaudiPhone, toLatinDigits } from "@/lib/auth/phone";
import { safeNextPath } from "@/lib/auth/redirects";
import { deleteAccountSchema, exerciseOverrideSchema, fieldErrors, loginSchema, newPasswordSchema, parseYoutubeId, profileUpdateSchema, signupSchema } from "@/lib/auth/schemas";

describe("normalizeSaudiPhone", () => {
  const E = "+966512345678";
  it.each([
    ["0512345678", E],
    ["512345678", E],
    ["966512345678", E],
    ["+966512345678", E],
    ["00966512345678", E],
    ["9660512345678", E],
    ["+966 0512345678", E],
    ["٠٥١٢٣٤٥٦٧٨", E],
    ["۰۵۱۲۳۴۵۶۷۸", E],
    ["+٩٦٦ ٥١ ٢٣٤ ٥٦٧٨", E],
    ["051 234 5678", E],
    ["051-234-5678", E],
    ["(051) 234.5678", E],
    ["  +966-51-234-5678  ", E],
    ["0599999999", "+966599999999"],
    ["0500000000", "+966500000000"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeSaudiPhone(input)).toBe(expected);
  });

  it.each([
    [""],
    ["   "],
    ["051234567"], // ناقص رقم
    ["05123456789"], // زائد رقم
    ["0412345678"], // ليس جوالًا (لا يبدأ بـ 5)
    ["0112345678"], // هاتف ثابت
    ["+971512345678"], // دولة أخرى
    ["+1 512 345 6789"],
    ["96651234567"],
    ["0512345abc"],
    ["05123+45678"],
    ["0512345678; drop table"],
    ["+966512345678+"],
  ])("يرفض %s", (input) => {
    expect(normalizeSaudiPhone(input)).toBeNull();
  });

  it("يرفض غير النصوص", () => {
    expect(normalizeSaudiPhone(null)).toBeNull();
    expect(normalizeSaudiPhone(512345678)).toBeNull();
    expect(normalizeSaudiPhone({})).toBeNull();
  });

  it("تحويل الأرقام العربية والعرض المحلي", () => {
    expect(toLatinDigits("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹")).toBe("01234567890123456789");
    expect(formatSaudiPhone("+966512345678")).toBe("051 234 5678");
    expect(normalizeSaudiPhone(formatSaudiPhone("+966512345678"))).toBe("+966512345678");
  });
});

describe("passwordIssues", () => {
  it("كلمة سر جيدة بلا مشاكل", () => {
    expect(passwordIssues("Tamreen-Sabah-47", { email: "sara@example.com", fullName: "سارة القحطاني" })).toEqual([]);
    expect(passwordIssues("حديد وعزيمة 2026")).toEqual([]);
  });
  it.each([
    ["Short1abc", ["too_short"]], // 9 أحرف
    ["abcdefghijk", ["no_digit"]],
    ["12345678901", ["no_letter"]],
    ["password123", ["common"]],
    ["PASSWORD123", ["common"]],
    ["aaaaaaaaaa1", ["repeated"]],
  ])("%s → %j", (password, expected) => {
    expect(passwordIssues(password)).toEqual(expected);
  });
  it("الطول الأدنى 10 بالضبط مقبول", () => {
    expect(passwordIssues("Abcdefgh12")).toEqual([]);
  });
  it("أطول من 72 بايت مرفوضة (حد bcrypt) حتى لو عدد الحروف أقل", () => {
    expect(passwordIssues(`a1${"x".repeat(71)}`)).toContain("too_long");
    expect(passwordIssues(`1${"ح".repeat(36)}`)).toContain("too_long"); // 37 حرفًا = 73 بايت
    expect(passwordIssues(`1${"ح".repeat(35)}a`)).not.toContain("too_long"); // 72 بايت
  });
  it("لا تحتوي الإيميل ولا الاسم ولا الجوال", () => {
    expect(passwordIssues("sara.q-2026-x", { email: "sara.q@example.com" })).toEqual(["contains_email"]);
    expect(passwordIssues("Mohammed-2026", { fullName: "Mohammed Al Harbi" })).toEqual(["contains_name"]);
    expect(passwordIssues("محمد-الحربي-2026", { fullName: "محمد الحربي" })).toEqual(["contains_name"]);
    expect(passwordIssues("a0512345678", { phone: "+966512345678" })).toEqual(["common"]);
    // جزء اسم أقصر من 3 أحرف لا يُحسب (وإلا رُفضت كلمات كثيرة بالخطأ)
    expect(passwordIssues("Al-tamreen-47", { fullName: "Al Harbi" })).toEqual([]);
  });
});

describe("age", () => {
  it("العمر يُحسب بيوم الميلاد بالضبط", () => {
    expect(ageOn("2008-12-25", "2026-12-25")).toBe(18);
    expect(ageOn("2008-12-26", "2026-12-25")).toBe(17);
    expect(ageOn("2013-12-25", "2026-12-25")).toBe(13);
    expect(ageOn("2013-12-26", "2026-12-25")).toBe(12);
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
    expect(ageOn("2000-02-29", "2026-03-01")).toBe(26);
  });
  it("الحالات", () => {
    expect(ageStatus("2008-12-25", "2026-12-25")).toBe("adult");
    expect(ageStatus("2008-12-26", "2026-12-25")).toBe("minor");
    expect(ageStatus("2013-12-25", "2026-12-25")).toBe("minor");
    expect(ageStatus("2013-12-26", "2026-12-25")).toBe("too_young");
    expect(ageStatus("2027-01-01", "2026-12-25")).toBe("invalid");
    expect(ageStatus("2026-02-30", "2026-12-25")).toBe("invalid");
    expect(ageStatus("not-a-date", "2026-12-25")).toBe("invalid");
    expect(ageStatus("1900-01-01", "2026-12-25")).toBe("too_old");
  });
  it("اليوم بتوقيت الرياض (UTC+3)", () => {
    expect(todayInRiyadh(new Date("2026-12-24T21:30:00Z"))).toBe("2026-12-25");
    expect(todayInRiyadh(new Date("2026-12-24T20:59:00Z"))).toBe("2026-12-24");
  });
});

const today = todayInRiyadh();
const yearsAgo = (n: number) => `${Number(today.slice(0, 4)) - n}${today.slice(4)}`;
const validSignup = {
  fullName: "سارة القحطاني",
  email: "Sara@Example.com ",
  phone: "٠٥١٢٣٤٥٦٧٨",
  birthDate: yearsAgo(25),
  password: "Tamreen-Sabah-47",
  passwordConfirm: "Tamreen-Sabah-47",
  privacyAck: true,
};

describe("signupSchema", () => {
  it("يقبل الصحيح ويطبّع الإيميل والجوال", () => {
    const out = signupSchema.parse(validSignup);
    expect(out.email).toBe("sara@example.com");
    expect(out.phone).toBe("+966512345678");
    expect(out.fullName).toBe("سارة القحطاني");
  });
  const bad = (patch: Record<string, unknown>) => {
    const res = signupSchema.safeParse({ ...validSignup, ...patch });
    return res.success ? {} : fieldErrors(res.error);
  };
  it("أخطاء الحقول برموز ثابتة", () => {
    expect(bad({ email: "not-an-email" }).email).toBe("email_invalid");
    expect(bad({ phone: "0112345678" }).phone).toBe("phone_invalid");
    expect(bad({ passwordConfirm: "different-47x" }).passwordConfirm).toBe("password_mismatch");
    expect(bad({ password: "short1", passwordConfirm: "short1" }).password).toBe("password_too_short");
    expect(bad({ password: "sara-example-47", passwordConfirm: "sara-example-47" }).password).toBe("password_contains_email");
    expect(bad({ privacyAck: false }).privacyAck).toBe("privacy_required");
    expect(bad({ birthDate: yearsAgo(10) }).birthDate).toBe("birth_too_young");
    expect(bad({ fullName: "<script>alert(1)</script>" }).fullName).toBe("name_invalid");
    expect(bad({ fullName: "س" }).fullName).toBe("name_short");
  });
  it("القاصر (13 إلى 17) يحتاج إقرار ولي الأمر", () => {
    expect(bad({ birthDate: yearsAgo(15) }).guardianAck).toBe("guardian_required");
    expect(signupSchema.safeParse({ ...validSignup, birthDate: yearsAgo(15), guardianAck: true }).success).toBe(true);
  });
  it("حقول زائدة لا تمر (لا role ولا disabled من العميل)", () => {
    const res = signupSchema.safeParse({ ...validSignup, role: "owner" });
    expect(res.success ? Object.keys(res.data) : []).not.toContain("role");
  });
});

describe("other schemas", () => {
  it("login لا يفحص قوة كلمة السر (حسابات قديمة) لكن يحد الطول", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x".repeat(2000) }).success).toBe(false);
  });
  it("كلمة سر جديدة: تطابق وقوة", () => {
    expect(newPasswordSchema.safeParse({ password: "Tamreen-Sabah-47", passwordConfirm: "Tamreen-Sabah-47" }).success).toBe(true);
    expect(newPasswordSchema.safeParse({ password: "Tamreen-Sabah-47", passwordConfirm: "x" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ password: "password123", passwordConfirm: "password123" }).success).toBe(false);
  });
  it("تعديل الملف: الحقول المسموحة فقط", () => {
    const out = profileUpdateSchema.parse({ fullName: "سارة", phone: "0512345678", sex: "female" });
    expect(out.phone).toBe("+966512345678");
    expect(profileUpdateSchema.safeParse({ role: "owner" }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ disabledAt: null, fullName: "سارة" }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({}).success).toBe(false);
  });
  it("حذف الحساب يحتاج الإيميل", () => {
    expect(deleteAccountSchema.safeParse({ confirmEmail: "a@b.co", password: "x" }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
  });
});

describe("parseYoutubeId", () => {
  it.each([
    ["dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtube.com/watch?v=dQw4w9WgXcQ&t=10s", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (input, id) => {
    expect(parseYoutubeId(input)).toBe(id);
  });
  it.each([
    [""],
    ["dQw4w9WgXc"], // 10
    ["dQw4w9WgXcQQ"], // 12
    ["http://www.youtube.com/watch?v=dQw4w9WgXcQ"], // ليس https
    ["https://evil.example/watch?v=dQw4w9WgXcQ"],
    ["https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=<script>"],
    ["javascript:alert(1)"],
    ["https://www.youtube.com/playlist?list=PL123"],
  ])("يرفض %s", (input) => {
    expect(parseYoutubeId(input)).toBeNull();
  });
  it("نموذج تعديل التمرين يحوّل الرابط إلى معرّف ويرفض الباطل", () => {
    const ok = exerciseOverrideSchema.safeParse({ exerciseId: "barbell-bench-press", youtube: "https://youtu.be/dQw4w9WgXcQ", hidden: false });
    expect(ok.success).toBe(true);
    expect(exerciseOverrideSchema.safeParse({ exerciseId: "barbell-bench-press", youtube: "https://evil.example/x" }).success).toBe(false);
    expect(exerciseOverrideSchema.safeParse({ exerciseId: "../../etc/passwd" }).success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("مسارات داخلية معروفة فقط", () => {
    expect(safeNextPath("/account", "/x")).toBe("/account");
    expect(safeNextPath("/admin", "/x")).toBe("/admin");
    expect(safeNextPath("/account?tab=1", "/x")).toBe("/account?tab=1");
    expect(safeNextPath("/", "/x")).toBe("/");
  });
  it.each([[null], [undefined], [""], ["//evil.example"], ["https://evil.example"], ["/\\evil.example"], ["/unknown"], ["/accountx"], ["javascript:alert(1)"], ["/account\n/x"], [`/account?${"a".repeat(300)}`], ["/login?next=https://evil.example"]])("يرفض %j", (next) => {
    expect(safeNextPath(next, "/fallback")).toBe("/fallback");
  });
  it("يطبّع المسار قبل الحكم عليه: الخروج من المسار المسموح بـ .. (صريحة أو مرمَّزة) مرفوض", () => {
    for (const next of ["/account/../login", "/account/%2e%2e/login", "/account/..%2flogin", "/account/%2E%2E%2Flogin", "/settings/../login", "/account//evil.example", "/account/%5cevil", "/account/%00", "/%61dmin/../x"]) {
      expect(safeNextPath(next, "/fallback"), next).toBe("/fallback");
    }
    // ما يبقى داخل المسار المسموح بعد التطبيع يُعاد مطبَّعًا.
    expect(safeNextPath("/account/a/../b", "/x")).toBe("/account/b");
    expect(safeNextPath("/account/./x?y=1#z", "/x")).toBe("/account/x?y=1#z");
    expect(safeNextPath("/progress/tests", "/x")).toBe("/progress/tests");
    // ما يطبَّع إلى مسار آخر مسموح يُعاد بصيغته المطبَّعة (لا بالنص الأصلي).
    expect(safeNextPath("/settings/../../", "/x")).toBe("/");
    expect(safeNextPath("/?next=1", "/fallback")).toBe("/fallback");
  });
});
