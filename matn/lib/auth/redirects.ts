/** مسارات داخلية مسموح التحويل إليها بعد الدخول. أي شيء آخر يرجع للبديل (لا تحويل مفتوح لموقع خارجي). */
const ALLOWED_PREFIXES = ["/account", "/admin", "/reset/update", "/settings", "/progress", "/program", "/library", "/body"];

export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next || next.length > 200) return fallback;
  // مسار مطلق داخلي فقط: يبدأ بشرطة واحدة، بلا // ولا \ ولا مخطط ولا محارف تحكم.
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next) || next.includes("://")) return fallback;
  if (next === "/") return next;
  const path = next.split(/[?#]/)[0];
  return ALLOWED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`)) ? next : fallback;
}
