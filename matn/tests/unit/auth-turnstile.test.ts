import { describe, expect, it, vi } from "vitest";
import { TURNSTILE_VERIFY_URL, verifyTurnstile } from "@/lib/auth/turnstile";

function fakeFetch(body: unknown, init: { status?: number } = {}) {
  return vi.fn(async (...args: Parameters<typeof fetch>) => (void args, new Response(JSON.stringify(body), { status: init.status ?? 200, headers: { "content-type": "application/json" } })));
}

describe("verifyTurnstile", () => {
  it("يرسل السر والرمز والعنوان إلى siteverify ويقبل النجاح", async () => {
    const f = fakeFetch({ success: true, hostname: "matn.example" });
    const res = await verifyTurnstile({ secret: "test-secret", token: "tok-123", remoteIp: "203.0.113.7", expectedHostname: "matn.example", fetchImpl: f as unknown as typeof fetch });
    expect(res).toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(TURNSTILE_VERIFY_URL);
    expect(init?.method).toBe("POST");
    const sent = init?.body as URLSearchParams;
    expect(sent.get("secret")).toBe("test-secret");
    expect(sent.get("response")).toBe("tok-123");
    expect(sent.get("remoteip")).toBe("203.0.113.7");
  });

  it("بلا رمز: يرفض بدون أي نداء شبكة", async () => {
    const f = fakeFetch({ success: true });
    for (const token of [undefined, null, "", "   ", "x".repeat(2049)]) {
      const res = await verifyTurnstile({ secret: "s", token, fetchImpl: f as unknown as typeof fetch });
      expect(res).toMatchObject({ ok: false, reason: "missing_token" });
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("رفض كلاودفلير يرجع الرموز", async () => {
    const f = fakeFetch({ success: false, "error-codes": ["invalid-input-response", 5] });
    expect(await verifyTurnstile({ secret: "s", token: "t", fetchImpl: f as unknown as typeof fetch })).toEqual({ ok: false, reason: "rejected", codes: ["invalid-input-response"] });
  });

  it("success يجب أن يكون true بالضبط", async () => {
    for (const success of ["true", 1, undefined, null]) {
      const f = fakeFetch({ success });
      expect((await verifyTurnstile({ secret: "s", token: "t", fetchImpl: f as unknown as typeof fetch })).ok).toBe(false);
    }
  });

  it("رمز صادر لموقع آخر مرفوض", async () => {
    const f = fakeFetch({ success: true, hostname: "evil.example" });
    expect(await verifyTurnstile({ secret: "s", token: "t", expectedHostname: "matn.example", fetchImpl: f as unknown as typeof fetch })).toMatchObject({ ok: false, reason: "hostname_mismatch" });
  });

  it("الفشل مغلق: خطأ شبكة أو رد 500 أو JSON تالف = رفض", async () => {
    const boom = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await verifyTurnstile({ secret: "s", token: "t", fetchImpl: boom as unknown as typeof fetch })).toMatchObject({ ok: false, reason: "unavailable" });
    expect(await verifyTurnstile({ secret: "s", token: "t", fetchImpl: fakeFetch({}, { status: 500 }) as unknown as typeof fetch })).toEqual({ ok: false, reason: "unavailable", codes: ["http_500"] });
    const garbage = vi.fn(async () => new Response("<html>", { status: 200 }));
    expect(await verifyTurnstile({ secret: "s", token: "t", fetchImpl: garbage as unknown as typeof fetch })).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it("مهلة: طلب معلّق يُلغى ويُرفض", async () => {
    const hang = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))));
    expect(await verifyTurnstile({ secret: "s", token: "t", timeoutMs: 20, fetchImpl: hang as unknown as typeof fetch })).toMatchObject({ ok: false, reason: "unavailable" });
  });
});
