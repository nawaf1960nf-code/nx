/**
 * قراءة مفتاح الفهرسة من القاعدة (دالة public_app_flags المفتوحة للزوار). بلا اعتماد على نكست،
 * حتى يستخدمها proxy.ts و lib/site/indexing.ts معًا. أي نقص أو فشل = false (لا فهرسة).
 */
export async function fetchIndexingFlag(supabaseUrl: string | null, anonKey: string | null, fetchImpl: typeof fetch = fetch, timeoutMs = 3_000): Promise<boolean> {
  if (!supabaseUrl || !anonKey) return false;
  try {
    const res = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/public_app_flags`, {
      method: "POST",
      headers: { apikey: anonKey, authorization: `Bearer ${anonKey}`, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as unknown;
    const row = (Array.isArray(data) ? data[0] : data) as { indexing_allowed?: unknown } | null;
    return row?.indexing_allowed === true;
  } catch {
    return false;
  }
}

/** ذاكرة قصيرة لكل نسخة سيرفر: طلب واحد للقاعدة كل دقيقة على الأكثر، والطلبات المتزامنة تشترك في نفس النداء. */
export function createIndexingCache(load: () => Promise<boolean>, ttlMs = 60_000, now: () => number = Date.now) {
  let value = false;
  let expires = 0;
  let pending: Promise<boolean> | null = null;
  return async function get(): Promise<boolean> {
    if (now() < expires) return value;
    pending ??= load()
      .catch(() => false)
      .then((v) => {
        value = v;
        expires = now() + ttlMs;
        pending = null;
        return v;
      });
    return pending;
  };
}

/** مسارات لا تُفهرس أبدًا حتى لو فُتحت الفهرسة. */
const NEVER_INDEX = ["/admin", "/account", "/login", "/signup", "/reset", "/confirm", "/auth", "/api", "/lab", "/onboarding", "/workout"];

export function robotsHeader(pathname: string, indexingAllowed: boolean): string | null {
  if (!indexingAllowed || NEVER_INDEX.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return "noindex, nofollow, noarchive";
  return null;
}
