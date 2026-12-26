import type { MessageKey } from "@/lib/i18n";

/**
 * نداء مسارات /api من المتصفح. كل طلب JSON ومن نفس الأصل (الكوكيز تُرسل تلقائيًا)، ولا نداء لأي نطاق آخر.
 */

export interface ApiOk<T> {
  ok: true;
  data: T;
}
export interface ApiFail {
  ok: false;
  error: string;
  status: number;
  fields: Record<string, string>;
  retryAfter: number | null;
}
export type ApiResult<T> = ApiOk<T> | ApiFail;

export async function api<T = Record<string, unknown>>(path: string, init: { method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown; signal?: AbortSignal } = {}): Promise<ApiResult<T>> {
  const method = init.method ?? (init.body === undefined ? "GET" : "POST");
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: init.body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
    });
  } catch {
    return { ok: false, error: "network", status: 0, fields: {}, retryAfter: null };
  }
  let json: Record<string, unknown> | null = null;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = null;
  }
  if (res.ok && json && json.ok === true) return { ok: true, data: json as T };
  const fields = json && typeof json.fields === "object" && json.fields !== null ? (json.fields as Record<string, string>) : {};
  return {
    ok: false,
    error: json && typeof json.error === "string" ? json.error : res.status === 404 ? "not_found" : "server",
    status: res.status,
    fields,
    retryAfter: json && typeof json.retryAfter === "number" ? json.retryAfter : null,
  };
}

const API_KEYS = new Set([
  "not_configured", "bad_origin", "bad_request", "validation", "rate_limited", "unauthenticated", "forbidden", "not_found", "captcha", "captcha_required", "link_invalid", "link_other_browser",
  "invalid_credentials", "email_not_confirmed", "signup_closed", "phone_taken", "confirm_mismatch", "share_exists", "server", "network",
]);

const FIELD_KEYS = new Set([
  "invalid", "name_short", "name_long", "name_invalid", "email_invalid", "phone_invalid", "phone_taken", "birth_invalid", "birth_too_young",
  "guardian_required", "privacy_required", "password_required", "password_too_short", "password_too_long", "password_no_letter", "password_no_digit",
  "password_common", "password_contains_email", "password_contains_name", "password_repeated", "password_mismatch", "password_same", "password_wrong",
  "confirm_mismatch", "youtube_invalid",
]);

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** رسالة عامة لرد فاشل. */
export function apiMessage(t: T, fail: ApiFail): string {
  const code = API_KEYS.has(fail.error) ? fail.error : "server";
  if (code === "rate_limited") return t("auth.api.rate_limited", { minutes: Math.max(1, Math.ceil((fail.retryAfter ?? 60) / 60)) });
  return t(`auth.api.${code}` as MessageKey);
}

/** رسالة خطأ حقل من رمزه، أو undefined. */
export function fieldMessage(t: T, code: string | undefined): string | undefined {
  if (!code) return undefined;
  return t(`auth.error.${FIELD_KEYS.has(code) ? code : "invalid"}` as MessageKey);
}

/**
 * تنقل بتحميل كامل للصفحة (لا تنقل داخلي): بعد الدخول والخروج والحذف يجب أن تُقرأ الكوكيز من جديد
 * وأن تُفرَّغ كل حالة في الذاكرة تخص الحساب السابق.
 */
export function hardNavigate(path: string): void {
  window.location.assign(new URL(path, window.location.origin).toString());
}
