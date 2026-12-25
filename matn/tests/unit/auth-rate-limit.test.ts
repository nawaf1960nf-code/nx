import { describe, expect, it } from "vitest";
import { checkAll, hit, MemoryRateStore, RATE_RULES, rateKey, type RateRule } from "@/lib/auth/rate-limit";

const RULE: RateRule = { name: "test:rule", max: 3, windowSeconds: 60 };

describe("hit (نافذة ثابتة)", () => {
  it("يسمح حتى الحد ثم يرفض مع وقت الانتظار", () => {
    const t0 = 1_000_000;
    let w = hit(null, RULE, t0);
    expect(w.decision).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
    w = hit(w.next, RULE, t0 + 1_000);
    w = hit(w.next, RULE, t0 + 2_000);
    expect(w.decision).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
    w = hit(w.next, RULE, t0 + 10_000);
    expect(w.decision).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 50 });
    // قبل نهاية النافذة بملي ثانية: ما زال مرفوضًا، وأقل انتظار ثانية واحدة
    w = hit(w.next, RULE, t0 + 59_999);
    expect(w.decision).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 1 });
    // عند نهاية النافذة بالضبط تبدأ نافذة جديدة
    w = hit(w.next, RULE, t0 + 60_000);
    expect(w.decision).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
    expect(w.next).toEqual({ windowStart: t0 + 60_000, hits: 1 });
  });
});

describe("MemoryRateStore", () => {
  it("كل مفتاح له عدّاده", async () => {
    let now = 0;
    const store = new MemoryRateStore(() => now);
    for (let i = 0; i < 3; i++) expect((await store.hit("a", RULE)).allowed).toBe(true);
    expect((await store.hit("a", RULE)).allowed).toBe(false);
    expect((await store.hit("b", RULE)).allowed).toBe(true);
    now = 60_000;
    expect((await store.hit("a", RULE)).allowed).toBe(true);
  });
  it("لا ينمو بلا حد", async () => {
    const store = new MemoryRateStore(() => 0, 50);
    for (let i = 0; i < 500; i++) await store.hit(`k${i}`, RULE);
    expect((store as unknown as { windows: Map<string, unknown> }).windows.size).toBeLessThanOrEqual(50);
  });
  it("checkAll: أي قاعدة تُستنفد ترفض، وكل العدّادات تُحسب", async () => {
    const store = new MemoryRateStore(() => 0);
    const ip: RateRule = { name: "x:ip", max: 5, windowSeconds: 60 };
    const email: RateRule = { name: "x:email", max: 2, windowSeconds: 600 };
    const checks = [
      { key: "ip", rule: ip },
      { key: "email", rule: email },
    ];
    expect((await checkAll(store, checks)).allowed).toBe(true);
    expect(await checkAll(store, checks)).toMatchObject({ allowed: true, remaining: 0 });
    expect(await checkAll(store, checks)).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 600 });
    // عدّاد العنوان حُسب في الثلاث محاولات
    expect((await store.hit("ip", ip)).remaining).toBe(1);
  });
});

describe("rateKey", () => {
  it("بصمة ثابتة لا تحتوي القيمة الخام وتختلف بالملح والقاعدة", async () => {
    const a = await rateKey(RATE_RULES.loginEmail, "sara@example.com", "salt-1");
    expect(a).toBe(await rateKey(RATE_RULES.loginEmail, "sara@example.com", "salt-1"));
    expect(a).toMatch(/^login:email:[0-9a-f]{32}$/);
    expect(a).not.toContain("sara");
    expect(a).not.toBe(await rateKey(RATE_RULES.loginEmail, "sara@example.com", "salt-2"));
    expect(a).not.toBe(await rateKey(RATE_RULES.loginEmail, "other@example.com", "salt-1"));
    expect(a.split(":").pop()).not.toBe((await rateKey(RATE_RULES.loginIp, "sara@example.com", "salt-1")).split(":").pop());
  });
  it("كل القواعد لها حد ونافذة موجبان واسم فريد", () => {
    const rules = Object.values(RATE_RULES);
    expect(new Set(rules.map((r) => r.name)).size).toBe(rules.length);
    for (const r of rules) {
      expect(r.max).toBeGreaterThan(0);
      expect(r.windowSeconds).toBeGreaterThan(0);
    }
  });
});
