/** مسارات داخلية مسموح التحويل إليها بعد الدخول. أي شيء آخر يرجع للبديل (لا تحويل مفتوح لموقع خارجي). */
const ALLOWED_PREFIXES = ["/account", "/admin", "/reset/update", "/settings", "/progress", "/program", "/library", "/body", "/partner", "/trainer"];

export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next || next.length > 200) return fallback;
  // مسار مطلق داخلي فقط: يبدأ بشرطة واحدة، بلا // ولا \ ولا مخطط ولا محارف تحكم.
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(next) || next.includes("://")) return fallback;
  // التطبيع قبل الفحص: "/account/../x" و"/account/%2e%2e/x" يُحكم عليهما بعد حلّهما، والنتيجة المطبَّعة هي ما يُعاد.
  let url: URL;
  try {
    url = new URL(next, "https://matn.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "https://matn.invalid") return fallback;
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return fallback;
  }
  if ((path.includes("/../") || path.endsWith("/..") || path.includes("//") || /[\\\u0000-\u001f]/.test(path))) return fallback;
  const normalized = `${url.pathname}${url.search}${url.hash}`;
  if (url.pathname === "/") return normalized === "/" ? "/" : fallback;
  return ALLOWED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`)) ? normalized : fallback;
}
