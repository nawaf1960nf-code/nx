/**
 * اهتزاز خفيف كتأكيد لمسي. أندرويد: navigator.vibrate. آيفون (سفاري 17.4+): لا يوجد vibrate،
 * لكن تبديل مفتاح <input type="checkbox" switch> يولّد نقرة لمسية من النظام؛ نضغطه برمجيًا داخل حدث اللمس.
 * كل شيء اختياري: بلا دعم لا يحدث شيء.
 */
let switchLabel: HTMLLabelElement | null = null;

function iosTick(): void {
  if (typeof document === "undefined") return;
  if (!switchLabel) {
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.cssText = "position:fixed;inset-inline-start:-100rem;top:0;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    switchLabel = label;
  }
  switchLabel.click();
}

export type HapticKind = "tick" | "success";

export function haptic(kind: HapticKind = "tick", enabled = true): void {
  if (!enabled || typeof navigator === "undefined") return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "success" ? [12, 40, 18] : 8);
      return;
    }
    // سفاري آيفون فقط: المفتاح غير مدعوم في غيره فلا فائدة من إنشائه.
    if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) iosTick();
  } catch {
    /* لا دعم */
  }
}
