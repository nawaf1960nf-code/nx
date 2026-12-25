/**
 * ترويسات الأمان وسياسة المحتوى (CSP). ملف بلا أي اعتماد حتى يستورده next.config.ts وproxy.ts والاختبارات.
 *
 * لماذا بصمات (hashes) لا nonce: الموقع يبني صفحاته مسبقًا (cacheComponents) ويخزنها الـ Service Worker للعمل بدون نت،
 * ودليل نكست يقول صراحةً إن nonce يشترط رسم كل صفحة عند الطلب ولا يتوافق مع الرسم المسبق الجزئي.
 * لذلك: الترويسة تحمل السياسة العامة، وبعد البناء تُحقن في كل صفحة ثابتة وسمة <meta> فيها بصمة كل سكربت
 * مضمَّن في تلك الصفحة (tools/csp-hashes.mjs). السياستان تتقاطعان، فالنتيجة: لا يعمل سكربت مضمَّن غير ما بُني.
 */

export interface CspOptions {
  dev?: boolean;
  /** أصل مشروع سوبابيس (https://xxxx.supabase.co) إن وُجد. */
  supabaseOrigin?: string | null;
  /** هل فحص كلاودفلير مفعّل؟ */
  turnstile?: boolean;
  /** بصمات السكربتات المضمَّنة ("sha256-…"). إن وُجدت حلّت محل 'unsafe-inline'. */
  scriptHashes?: readonly string[];
}

const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
// مشغّل يوتيوب المضمَّن (شاشة التمرين والمكتبة): إطار فقط، بلا سكربت من يوتيوب في صفحتنا.
const YOUTUBE_FRAMES = ["https://www.youtube-nocookie.com", "https://www.youtube.com"];

export function cspDirectives(opts: CspOptions = {}): Record<string, string[]> {
  const supabase = opts.supabaseOrigin ?? null;
  const supabaseWs = supabase ? supabase.replace(/^http/, "ws") : null;
  const inline = opts.scriptHashes && opts.scriptHashes.length > 0 ? opts.scriptHashes.map((h) => `'${h}'`) : ["'unsafe-inline'"];

  const script = ["'self'", ...inline, "'wasm-unsafe-eval'"];
  if (opts.dev) script.push("'unsafe-eval'");
  if (opts.turnstile) script.push(TURNSTILE_ORIGIN);

  const connect = ["'self'", "blob:", "data:"];
  if (supabase) connect.push(supabase);
  if (supabaseWs) connect.push(supabaseWs);
  if (opts.dev) connect.push("ws:");

  const frame = [...YOUTUBE_FRAMES];
  if (opts.turnstile) frame.push(TURNSTILE_ORIGIN);

  const img = ["'self'", "blob:", "data:", "https://i.ytimg.com"];
  if (supabase) img.push(supabase);

  return {
    "default-src": ["'self'"],
    "script-src": script,
    // سمات style المضمَّنة يولّدها رياكت والمجسم؛ لا مصدر أنماط خارجي.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": img,
    "font-src": ["'self'", "data:"],
    "connect-src": connect,
    "media-src": ["'self'", "blob:", "data:"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "frame-src": frame,
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    ...(opts.dev ? {} : { "upgrade-insecure-requests": [] }),
  };
}

export function serializeCsp(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([name, values]) => (values.length > 0 ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}

export function buildCsp(opts: CspOptions = {}): string {
  return serializeCsp(cspDirectives(opts));
}

/**
 * نسخة الوسمة <meta>: script-src فقط (المتصفح يتجاهل frame-ancestors في الوسمة، والباقي في الترويسة).
 */
export function buildMetaCsp(opts: CspOptions & { scriptHashes: readonly string[] }): string {
  const all = cspDirectives(opts);
  return serializeCsp({ "script-src": all["script-src"] });
}

/** ردود JSON لا تحتاج أي مصدر. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";

export const PERMISSIONS_POLICY = [
  "camera=(self)",
  "microphone=(self)",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "bluetooth=()",
  "serial=()",
  "hid=()",
  "midi=()",
  "magnetometer=()",
  "gyroscope=()",
  "accelerometer=()",
  "display-capture=()",
  "browsing-topics=()",
  "interest-cohort=()",
].join(", ");

export interface HeaderOptions extends CspOptions {
  /** HSTS فقط على الإنتاج (المتصفح يتجاهله على http، لكن لا نرسله في التطوير المحلي). */
  hsts?: boolean;
}

export function securityHeaders(opts: HeaderOptions = {}): { key: string; value: string }[] {
  const headers = [
    { key: "Content-Security-Policy", value: buildCsp(opts) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  ];
  if (opts.hsts) headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  return headers;
}

/** مسارات لا تُخدَّم أبدًا: ملفات مخفية، نسخ احتياطية، خرائط المصدر، ملفات إعداد. */
const BLOCKED_PATH = /(^|\/)\.(?!well-known(\/|$))[^/]*|(\.(map|bak|old|orig|swp|sql|sqlite|db|log|env|pem|key|zip|tar|gz|tgz|7z|rar)$)|~$|^\/(node_modules|supabase|tests|tools)(\/|$)|(^|\/)(package(-lock)?\.json|tsconfig\.json|next\.config\.[a-z]+|Dockerfile|docker-compose\.ya?ml)$/i;

export function isBlockedPath(pathname: string): boolean {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return true; // ترميز تالف
  }
  if (path.includes("\0") || path.includes("..") || path.includes("\\")) return true;
  // ملفات البناء الثابتة تبقى (خرائط CSS/JS لا تُولَّد في الإنتاج أصلًا؛ إن وُجدت تُحجب).
  return BLOCKED_PATH.test(path);
}

/** CORS: نفس الأصل فقط. يرجع true إذا الطلب مسموح (لا ترويسة Origin = طلب من نفس الصفحة أو أداة). */
export function isAllowedOrigin(originHeader: string | null, allowed: readonly string[]): boolean {
  if (originHeader === null) return true;
  if (originHeader === "null") return false;
  return allowed.includes(originHeader);
}
