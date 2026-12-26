/**
 * فحص «إنسان» من كلاودفلير (Turnstile): التحقق من الرمز على السيرفر.
 * دالة صافية تأخذ `fetch` كمدخل حتى تُختبر بلا شبكة. لا تُسجَّل الرموز ولا المفتاح السري.
 */

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult =
  | { ok: true }
  | { ok: false; reason: "missing_token" | "rejected" | "unavailable" | "hostname_mismatch"; codes: readonly string[] };

export interface TurnstileOptions {
  secret: string;
  token: string | null | undefined;
  remoteIp?: string | null;
  /** إن حُدد: يجب أن يطابق اسم النطاق الذي حُلّ عليه الفحص (يمنع إعادة استخدام رمز من موقع آخر). */
  expectedHostname?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface SiteverifyBody {
  success?: unknown;
  hostname?: unknown;
  "error-codes"?: unknown;
}

export async function verifyTurnstile(opts: TurnstileOptions): Promise<TurnstileResult> {
  const token = typeof opts.token === "string" ? opts.token.trim() : "";
  if (token === "" || token.length > 2048) return { ok: false, reason: "missing_token", codes: [] };

  const body = new URLSearchParams({ secret: opts.secret, response: token });
  if (opts.remoteIp) body.set("remoteip", opts.remoteIp);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 8_000);
  let data: SiteverifyBody;
  try {
    const res = await (opts.fetchImpl ?? fetch)(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, reason: "unavailable", codes: [`http_${res.status}`] };
    data = (await res.json()) as SiteverifyBody;
  } catch {
    // الفشل مغلق: تعذّر الوصول لكلاودفلير = لا نقبل الطلب.
    return { ok: false, reason: "unavailable", codes: [] };
  } finally {
    clearTimeout(timer);
  }

  const codes = Array.isArray(data["error-codes"]) ? data["error-codes"].filter((c): c is string => typeof c === "string") : [];
  if (data.success !== true) return { ok: false, reason: "rejected", codes };
  if (opts.expectedHostname && data.hostname !== opts.expectedHostname) return { ok: false, reason: "hostname_mismatch", codes };
  return { ok: true };
}
