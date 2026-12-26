import { expect, request as pwRequest, test } from "@playwright/test";

/**
 * RL-01 (المراجعة الأمنية الثانية): طلبات بلا ترويسة الوسيط الموثوق تتشارك عدّادًا واحدًا. زائر واحد يملؤه لا يقفل الدخول ولا التسجيل على الباقين:
 * الدخول يتحول إلى «فحص الإنسان مطلوب» (لا رفض مؤقت)، والتسجيل والاستعادة لا يستخدمان عدّاد العنوان المشترك أصلًا (فحص الإنسان عندهما مع كل طلب).
 * يعمل على بناء الحسابات مقابل الخادم الوهمي (رأس auth-configured.spec.ts)، ويُشغَّل بعده لأنه يملأ العدّاد المشترك في ذاكرة الخادم.
 * لا يثبت: أن رمز فحص صحيحًا يمرّ فعلًا (كلاودفلير غير متاح هنا، والتحقق يفشل مغلقًا)؛ ذلك مغطى في اختبار الوحدة للقرار نفسه.
 */

const enabled = process.env.MATN_E2E_AUTH_STUB === "1";
const ORIGIN = `http://localhost:${process.env.PORT ?? "3000"}`;
const SARA = { email: "sara@matn.test", password: "Tamreen-Sabah-47" };

test.describe("shared address bucket", () => {
  test.skip(!enabled, "needs the stub build (see the header of auth-configured.spec.ts)");

  test("زائر بلا عنوان موثوق يملأ العدّاد المشترك: الباقون لا يُقفل عليهم الدخول ولا التسجيل", async ({}, info) => {
    const shared = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN } });
    const post = async (url: string, data: unknown) => {
      const res = await shared.post(url, { data });
      return { status: res.status(), body: (await res.json()) as { ok: boolean; error?: string } };
    };

    // 25 محاولة دخول فاشلة من العدّاد المشترك (حد العنوان 20 / 15 دقيقة).
    const seen: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const r = await post("/api/auth/login", { email: `attacker${i}@matn.test`, password: "Wrong-Password-47" });
      seen.push(`${r.status}:${r.body.error}`);
    }
    // لا رفض مؤقت أبدًا في العدّاد المشترك؛ بعد الامتلاء يُطلب فحص الإنسان.
    expect(seen.filter((s) => s.includes("rate_limited"))).toEqual([]);
    expect(seen.at(-1)).toBe("429:captcha_required");

    // شخص آخر في نفس العدّاد المشترك (صاحبة حساب حقيقية): لا يُقال لها «انتظري»، بل «أثبتي أنك إنسان».
    const victim = await post("/api/auth/login", SARA);
    expect(`${victim.status}:${victim.body.error}`).toBe("429:captcha_required");
    // ومع رمز الفحص يتجاوز الطلب حد المحاولات ويصل إلى التحقق من الرمز نفسه (هنا يفشل مغلقًا لأن كلاودفلير غير متاح).
    const withToken = await post("/api/auth/login", { ...SARA, turnstileToken: "stub-token" });
    expect(["rate_limited", "captcha_required"]).not.toContain(withToken.body.error);

    // من له عنوان حقيقي لا يتأثر إطلاقًا.
    const real = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN, "x-real-ip": `10.77.${info.project.name === "mobile" ? 1 : 2}.${(Date.now() % 200) + 1}` } });
    expect((await real.post("/api/auth/login", { data: SARA })).status()).toBe(200);

    // التسجيل وطلب الاستعادة وإعادة الإرسال من العدّاد المشترك: 8 طلبات (حد العنوان 5 / ساعة) ولا رفض مؤقت.
    for (const [url, body] of [
      ["/api/auth/signup", (i: number) => ({ fullName: "زائر جديد", email: `new${i}-${Date.now()}@matn.test`, password: "Tamreen-Jadeed-47", phone: null, birthDate: "1995-05-05", turnstileToken: "stub-token" })],
      ["/api/auth/reset-request", (i: number) => ({ email: `someone${i}-${Date.now()}@matn.test`, turnstileToken: "stub-token" })],
      ["/api/auth/resend", (i: number) => ({ email: `someone${i}-${Date.now()}@matn.test`, turnstileToken: "stub-token" })],
    ] as const) {
      const results: string[] = [];
      for (let i = 0; i < 8; i += 1) {
        const r = await post(url, body(i));
        results.push(`${r.status}:${r.body.error ?? "ok"}`);
      }
      expect(results.filter((s) => s.startsWith("429")), url).toEqual([]);
    }
    // رابط البريد والخروج والإعدادات العامة: لا فحص إنسان فيها، وعدّاد العنوان المشترك لا يُطبَّق عليها (وإلا قفلها زائر واحد على الجميع).
    const confirm: number[] = [];
    for (let i = 0; i < 25; i += 1) confirm.push((await shared.post("/api/auth/confirm", { data: { tokenHash: `x${i}`, type: "signup" } })).status());
    expect(confirm.filter((c) => c === 429), "confirm").toEqual([]);
    const logout: number[] = [];
    for (let i = 0; i < 35; i += 1) logout.push((await shared.post("/api/auth/logout", { data: {} })).status());
    expect(logout.filter((c) => c === 429), "logout").toEqual([]);
    const flags: number[] = [];
    for (let i = 0; i < 130; i += 1) flags.push((await shared.get("/api/public/flags")).status());
    expect(flags.filter((c) => c === 429), "flags").toEqual([]);
    await Promise.all([shared.dispose(), real.dispose()]);
  });
});
