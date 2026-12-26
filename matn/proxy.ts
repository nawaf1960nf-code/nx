import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { parseOwnerEmails, parsePublicEnv } from "./lib/env/schema";
import { isAllowedOrigin, isBlockedPath } from "./lib/server/security-headers";
import { createIndexingCache, fetchIndexingFlag, robotsHeader } from "./lib/site/indexing-flag";
import { SESSION_COOKIE_OPTIONS } from "./lib/supabase/cookie-options";

/**
 * بوابة قبل كل طلب (بديل middleware في نكست 16):
 * 1. ملفات لا تُخدَّم أبدًا (.env، .git، نسخ احتياطية، خرائط مصدر) → 404.
 * 2. /api: نفس الأصل فقط (لا CORS مفتوح).
 * 3. كل صفحة: ترويسة X-Robots-Tag تمنع الفهرسة ما لم يفتحها المالك (الافتراضي مغلق).
 * 4. /library/<id>: دائمًا من الهيكل المبني (لا صفحات تُولَّد وقت التشغيل بلا بصمات CSP).
 * 5. /account و/reset/update و/partner و/trainer: تحتاج جلسة يتحقق منها خادم سوبابيس. /admin: تحتاج المالك؛ غيره يرى 404.
 * هذا خط الدفاع الأول فقط: كل مسار /api يعيد الفحص بنفسه، وصلاحيات الصف في القاعدة هي الحكم الأخير.
 */

const env = parsePublicEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});

const indexingAllowed = createIndexingCache(() => fetchIndexingFlag(env.supabaseUrl, env.supabaseAnonKey));

async function withRobots(pathname: string, res: NextResponse): Promise<NextResponse> {
  // بلا حسابات لا توجد قاعدة تُسأل: مغلق دائمًا وبلا أي نداء شبكة.
  const allowed = env.accountsConfigured ? await indexingAllowed() : false;
  const value = robotsHeader(pathname, allowed);
  if (value) res.headers.set("X-Robots-Tag", value);
  return res;
}

function under(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

function notFound(request: NextRequest): NextResponse {
  // مسار غير موجود عمدًا: نكست يرسم صفحة 404 العادية بحالة 404.
  return NextResponse.rewrite(new URL("/_matn-not-found", request.url), { status: 404 });
}

function allowedOrigins(request: NextRequest): string[] {
  const out = new Set<string>([request.nextUrl.origin]);
  if (env.siteUrl) out.add(env.siteUrl);
  const host = request.headers.get("host");
  if (!env.siteUrl && host) {
    out.add(`http://${host}`);
    out.add(`https://${host}`);
  }
  return [...out];
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (isBlockedPath(pathname)) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  if (under(pathname, "/api")) {
    const origin = request.headers.get("origin");
    const allowed = isAllowedOrigin(origin, allowedOrigins(request));
    if (request.method === "OPTIONS") {
      // طلب استئذان من موقع آخر: مرفوض بلا أي ترويسة سماح. من نفس الأصل لا يحتاج استئذانًا أصلًا.
      return new NextResponse(null, { status: allowed && origin ? 204 : 403, headers: { Vary: "Origin", "Cache-Control": "no-store" } });
    }
    if (!allowed) return NextResponse.json({ ok: false, error: "bad_origin" }, { status: 403, headers: { Vary: "Origin", "Cache-Control": "no-store" } });
    const res = NextResponse.next();
    res.headers.set("Vary", "Origin");
    return res;
  }

  // AUD-02: صفحة تمرين غير مبنية مسبقًا لا يولّدها السيرفر وقت التشغيل (الصفحة المولَّدة بلا وسمة بصمات CSP).
  // كل /library/<id> يُخدَّم من الهيكل المبني "/library/_" نفسه؛ الشاشة تقرأ المعرّف من عنوان المتصفح.
  const exercise = /^\/library\/([^/]+)\/?$/.exec(pathname);
  if (exercise && exercise[1] !== "_") {
    const target = request.nextUrl.clone();
    target.pathname = "/library/_";
    return withRobots(pathname, NextResponse.rewrite(target));
  }

  if (under(pathname, "/auth/confirm")) {
    // الرابط يحمل رمزًا لمرة واحدة: لا يُخزَّن ولا يُرسل في Referer.
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    return res;
  }

  const needsOwner = under(pathname, "/admin");
  // الشريك والمدرب ميزتان لا توجدان بلا حسابات: في نشر بلا حسابات مسارهما 404 (لا تحويل لصفحة الدخول).
  const accountsOnly = under(pathname, "/partner") || under(pathname, "/trainer");
  const needsUser = needsOwner || accountsOnly || under(pathname, "/account") || under(pathname, "/reset/update");
  if (!needsUser) return withRobots(pathname, NextResponse.next());

  if (!env.accountsConfigured || !env.supabaseUrl || !env.supabaseAnonKey) {
    // لا حسابات في هذا النشر: لوحة المالك غير موجودة، وصفحة الحساب تحوّل لصفحة الدخول التي تشرح الوضع بصراحة.
    return needsOwner || accountsOnly ? notFound(request) : NextResponse.redirect(new URL("/login", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        for (const { name, value } of items) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of items) response.cookies.set(name, value, options);
      },
    },
  });

  // getUser يسأل خادم سوبابيس (لا يكتفي بقراءة الكوكي)، ويجدد الجلسة إن لزم.
  let userId: string | null = null;
  let email: string | null = null;
  let confirmed = false;
  try {
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
    email = data.user?.email?.toLowerCase() ?? null;
    confirmed = Boolean(data.user?.email_confirmed_at);
  } catch {
    userId = null;
  }

  const toLogin = () => {
    const url = new URL("/login", request.url);
    if (!needsOwner) url.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(url);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  };

  if (!userId) return needsOwner ? notFound(request) : toLogin();

  let role: string | null = null;
  let disabled = false;
  try {
    const { data } = await supabase.from("profiles").select("role, disabled_at").eq("id", userId).maybeSingle<{ role: string; disabled_at: string | null }>();
    role = data?.role ?? null;
    disabled = Boolean(data?.disabled_at);
  } catch {
    role = null;
  }
  if (disabled) return needsOwner ? notFound(request) : toLogin();

  if (needsOwner) {
    const owners = parseOwnerEmails(process.env.OWNER_EMAILS);
    const isOwner = role === "owner" && confirmed && email !== null && owners.includes(email);
    if (!isOwner) return notFound(request);
  }

  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return response;
}

export const config = {
  // كل شيء عدا ملفات البناء الثابتة والصور المحسّنة (لا تحتاج فحصًا، وترويسات الأمان تأتيها من next.config.ts).
  matcher: ["/((?!_next/static|_next/image).*)"],
};
