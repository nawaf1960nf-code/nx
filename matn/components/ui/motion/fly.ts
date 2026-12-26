/** هل المستخدم طلب تقليل الحركة؟ */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * يطيّر عنصرًا من مستطيل المصدر إلى مكانه الحالي ويستقر (FLIP بـWeb Animations: transform و opacity فقط).
 * العنصر في مكانه النهائي من أول لحظة، فالحركة ردّ فعل بصري فقط ولا تؤخر شيئًا.
 */
export function flyFrom(element: HTMLElement, from: DOMRect | null, opts: { durationMs?: number } = {}): void {
  if (!from || prefersReducedMotion() || typeof element.animate !== "function") return;
  const to = element.getBoundingClientRect();
  if (to.width === 0 || to.height === 0) return;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const spring = getComputedStyle(document.documentElement).getPropertyValue("--ease-spring").trim() || "cubic-bezier(0.34, 1.4, 0.64, 1)";
  element.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(1.25)`, opacity: 0.35 },
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
    ],
    { duration: opts.durationMs ?? 400, easing: spring, fill: "backwards" },
  );
}
